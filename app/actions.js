'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { phoneInCountry } from '@/lib/countries'

// Never saved as leads (Kamran's own list): HCT / UTAS and IBDAA school
const NEVER_LEAD = /higher college of technology|\bhct\b|\butas\b|university of technology and applied sciences|\bibdaa?\b|الكلية التقنية العليا|جامعة التقنية والعلوم التطبيقية|إبداع|ابداع/i
const LEAD_STATUSES = ['new', 'approved', 'skipped', 'contacted', 'replied', 'meeting', 'won', 'lost']
// Same number of days as the client_mark_sent function in Supabase
// Sent on a Wednesday -> follow-up on the Thursday of the next week
const FOLLOWUP_DAYS = 15
// Follow-ups stop after this many, even with no reply
const MAX_FOLLOWUPS = 2
// Two different candidates' CVs never go to the same company within this many days
const CANDIDATE_GAP_DAYS = 7
const BOUNCE_LABEL = 'Bounced'

export async function updateLead({ id, status, notes }) {
  if (!LEAD_STATUSES.includes(status)) return { error: 'Unknown status.' }
  const supabase = createClient()
  const { error } = await supabase
    .from('leads')
    .update({ status, notes: notes || null, updated_at: new Date().toISOString() })
    .eq('id', id)
  if (error) return { error: 'Could not save. Only admins can edit leads.' }
  revalidatePath('/dashboard')
  return { ok: true }
}

// Admin: correct a lead's email address
export async function updateLeadEmail({ id, email }) {
  const e = String(email || '').trim().toLowerCase().slice(0, 120)
  if (e && !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(e)) return { error: 'That email does not look right.' }
  const supabase = createClient()
  const { error } = await supabase.from('leads').update({ email: e || null, updated_at: new Date().toISOString() }).eq('id', id)
  if (error) return { error: 'Only admins can edit leads.' }
  revalidatePath('/dashboard')
  return { ok: true }
}

export async function setFollowupDone({ id, done }) {
  const supabase = createClient()
  const { error } = await supabase.from('followups').update({ done }).eq('id', id)
  if (error) return { error: 'Could not update follow-up.' }
  revalidatePath('/dashboard')
  return { ok: true }
}

// Client or admin: approve / reject a drafted email (optionally with edits)
export async function reviewOutreach({ id, action, message, subject }) {
  const supabase = createClient()
  const { data, error } = await supabase.rpc('review_outreach', {
    p_id: id,
    p_action: action,
    p_message: message ?? null,
    p_subject: subject ?? null,
  })
  if (error || data !== 'ok') {
    const reasons = {
      not_draft: 'This email was already reviewed.',
      forbidden: 'You can only review emails for your own company.',
    }
    return { error: reasons[data] || 'Could not save your review. Refresh and try again.' }
  }
  revalidatePath('/dashboard')
  return { ok: true }
}

// Admin: take back an approved email before it is sent (e.g. wrong company). The lead is marked Skipped.
export async function rejectApproved({ id }) {
  const supabase = createClient()
  if (!(await canManage(supabase))) return { error: 'Only admins can reject emails.' }
  const { data: o } = await supabase.from('outreach').select('id, lead_id, client_id, status, leads(business_name, status)').eq('id', id).single()
  if (!o) return { error: 'Email not found.' }
  if (o.status !== 'approved') return { error: o.status === 'sent' ? 'Already sent, it cannot be taken back.' : 'This email is not in the approved list.' }
  const { error } = await supabase.from('outreach').update({ status: 'rejected' }).eq('id', id).eq('status', 'approved')
  if (error) return { error: 'Could not reject it.' }
  if (['new', 'approved'].includes(o.leads?.status)) await supabase.from('leads').update({ status: 'skipped', updated_at: new Date().toISOString() }).eq('id', o.lead_id)
  await supabase.from('agent_events').insert({ client_id: o.client_id, kind: 'clear', message: `Approved email to ${o.leads?.business_name || 'lead'} rejected` })
  revalidatePath('/dashboard')
  return { ok: true }
}

// Admin: after sending an approved email, record it as sent
export async function markSent({ id }) {
  const supabase = createClient()
  const { data: o, error } = await supabase
    .from('outreach')
    .select('id, lead_id, client_id, message_draft, file_kind, candidate_id, leads(business_name, status)')
    .eq('id', id)
    .single()
  if (error || !o) return { error: 'Email not found.' }
  // candidates: no follow-ups unless they paid for them (Settings > Candidates > Follow-ups)
  let planFollowup = true
  if (o.candidate_id) {
    const { data: c } = await supabase.from('candidates').select('followups').eq('id', o.candidate_id).single()
    planFollowup = Boolean(c?.followups)
  }

  const now = new Date().toISOString()
  const { error: upErr } = await supabase
    .from('outreach')
    .update({ status: 'sent', sent_at: now, message_sent: o.message_draft })
    .eq('id', id)
  if (upErr) return { error: 'Only admins can mark emails as sent.' }

  if (['new', 'approved'].includes(o.leads?.status)) {
    await supabase.from('leads').update({ status: 'contacted', updated_at: now }).eq('id', o.lead_id)
  }
  const due = new Date(Date.now() + FOLLOWUP_DAYS * 86400000).toISOString().slice(0, 10)
  if (planFollowup) await supabase.from('followups').insert({
    lead_id: o.lead_id,
    outreach_id: o.id,
    client_id: o.client_id,
    due_date: due,
    draft_message: followupText({ kind: o.file_kind, name: o.leads?.business_name, round: 1, me: await senderOf(supabase, o.client_id) }),
  })
  await supabase.from('agent_events').insert({
    client_id: o.client_id,
    kind: 'send',
    message: `Email sent to ${o.leads?.business_name || 'lead'}`,
  })
  revalidatePath('/dashboard')
  return { ok: true }
}

// Which Gmail sends: resume emails from the personal Gmail, everything else from the company Gmail
async function accountForKind(supabase, fileKind, candidateId, clientId) {
  const { envAccount, decrypt } = await import('@/lib/mailAccounts')
  // someone's own profile: only their own mailbox, never KS Tech's
  const me = await senderOf(supabase, clientId)
  if (me) {
    const { data: own } = await supabase.from('mail_accounts').select('*').eq('client_id', me.clientId).order('created_at')
    const w = fileKind === 'resume' ? 'resume' : 'company'
    const r = (own || []).find((x) => x.purpose === w) || (own || []).find((x) => x.purpose === 'any') || (own || [])[0]
    if (!r) return { error: 'Connect your email first: Settings > My email.' }
    try { return { acc: { email: r.email, display_name: r.display_name || (w === 'resume' ? me.name : me.company), provider: r.provider, host: r.smtp_host, port: r.smtp_port, pass: decrypt(r.secret) } } }
    catch { return { error: 'Could not unlock your email. Connect it again on Settings > My email.' } }
  }
  // a candidate's CV always goes from his own Gmail
  if (candidateId) {
    const { data: c } = await supabase.from('candidates').select('name, email, mail_account_id').eq('id', candidateId).single()
    if (!c) return { error: 'This candidate was removed.' }
    const { data: r } = c.mail_account_id ? await supabase.from('mail_accounts').select('email, display_name, provider, smtp_host, smtp_port, secret').eq('id', c.mail_account_id).single() : { data: null }
    if (!r) return { error: `${c.name}'s Gmail is not connected. Add it again on Settings > Candidates.` }
    try { return { acc: { email: r.email, display_name: c.name, provider: r.provider, host: r.smtp_host, port: r.smtp_port, pass: decrypt(r.secret) }, candidate: true } }
    catch { return { error: `Could not unlock ${c.name}'s Gmail. Add his app password again.` } }
  }
  const want = fileKind === 'resume' ? 'resume' : 'company'
  const { data: list } = await supabase.from('mail_accounts').select('*').order('created_at')
  const rows = (list || []).filter((x) => !x.client_id)
  const fixed = want === 'resume' ? 'gemkam@gmail.com' : 'kzstech000@gmail.com'
  const r = rows.find((x) => x.email === fixed) || rows.find((x) => x.purpose === want)
  if (r) {
    try { return { acc: { email: r.email, display_name: r.display_name, provider: r.provider, host: r.smtp_host, port: r.smtp_port, pass: decrypt(r.secret) } } }
    catch { return { error: 'Could not unlock this account. MAIL_SECRET may have changed; add the account again.' } }
  }
  if (envAccount()?.email === fixed) return { acc: { ...envAccount(), provider: 'gmail' } }
  return { error: `${fixed} is not connected yet. Add it on Settings > Email accounts with its app password.` }
}

// Short, warm follow-up. Round 1 eight days after the first email, round 2 two weeks after that.
function followupText({ kind, name, round = 1, me = null }) {
  const co = englishName(name) || 'your team'
  if (kind === 'resume') {
    return round === 1
      ? `Good day! I hope you are doing well. I am following up on my application to ${co} last week, with my CV attached. I would be truly grateful for a few minutes of your time, even a short call, whenever it suits you.\n\nThank you for your kind consideration.`
      : `Good day! Just a gentle reminder about my application to ${co}. I am still very keen to be part of your team, and I would be happy to meet at any time that suits you.\n\nThank you once again.`
  }
  if (me) {
    return round === 1
      ? `Good day! I hope all is well at ${co}. I am just following up on our company profile I sent earlier. We would be glad to look at what ${co} needs and send you a clear quotation.\n\nWould a short meeting or a quick call this week suit you?\n\nBest regards,\n${me.name}\n${me.company}${me.phone ? `\n${me.phone}` : ''}`
      : `Good day! A quick last note from our side. If ${co} ever needs us, we are in ${me.location} and happy to meet at a time that suits you.\n\nThank you for your time.\n${me.name}\n${me.company}${me.phone ? `\n${me.phone}` : ''}`
  }
  const en = round === 1
    ? `Good day! I hope all is well at ${co}. I am just following up on our company profile I sent last week. Whatever ${co} needs in IT, we tailor it to your business and budget, at competitive prices with a clear quotation upfront.\n\nWould a short visit or a quick call this week suit you?`
    : `Good day! A quick last note from our side. If ${co} ever needs reliable IT support, networking, CCTV or business software, we are right here in Al Khuwair, Muscat, and happy to visit at a time that suits you.\n\nThank you for your time.`
  if (kind === 'resume' || !/[\u0600-\u06FF]/.test(String(name || ''))) return en
  const ar = round === 1
    ? 'تحية طيبة وبعد،\n\nنود متابعة رسالتنا السابقة التي أرسلنا فيها الملف التعريفي لشركتنا الأسبوع الماضي. نصمم خدماتنا التقنية وفق احتياجات مؤسستكم وميزانيتها، بأسعار تنافسية وعرض سعر واضح مسبقًا.\n\nهل يناسبكم أن نزوركم زيارة قصيرة أو نتواصل معكم هاتفيًا هذا الأسبوع؟\n\nمع خالص التحية والتقدير،\nKS TECH LLC'
    : 'تحية طيبة وبعد،\n\nهذه رسالة أخيرة منا. إذا احتاجت مؤسستكم في أي وقت إلى دعم تقني موثوق أو شبكات أو كاميرات مراقبة أو برامج أعمال، فنحن قريبون منكم في الخوير، مسقط، ويسعدنا زيارتكم في الوقت الذي يناسبكم.\n\nشكرًا لوقتكم،\nKS TECH LLC'
  return `${ar}\n\n* * *\n\n${en}`
}

// IMAP server for reading replies (same mailbox that sent the email)
const IMAP_HOSTS = { gmail: 'imap.gmail.com', outlook: 'outlook.office365.com', yahoo: 'imap.mail.yahoo.com', zoho: 'imap.zoho.com' }
const FREE_MAIL = /^(gmail|googlemail|hotmail|outlook|live|yahoo|icloud|me|aol|omantel|omantel\.net|ymail)\./i

// "Thank you, we will get back to you" and out-of-office mails are not real replies
function isAutoReply({ subject, headers, text }) {
  const h = String(headers || '').toLowerCase()
  if (/^auto-submitted:\s*(?!no\b)\S+/m.test(h) || /^x-autoreply:|^x-autorespond:|^x-auto-response-suppress:\s*all/m.test(h) || /^precedence:\s*(auto_reply|bulk|junk)/m.test(h)) return true
  if (/(auto(matic)?[\s_-]*(reply|response|responder)|out of (the )?office|\booo\b|away from (the )?office|on (annual )?leave|delivery status|undeliver|mail delivery|returned mail|we have received|received your (email|message|enquiry|inquiry|mail)|thank you for (your|contacting|reaching|writing))/i.test(subject || '')) return true
  const body = String(text || '').replace(/^>.*$/gm, '').replace(/On .{5,120} wrote:[\s\S]*$/i, '').trim()
  if (body.length < 450 && /(get back to you|will (respond|reply|revert|contact you)|as soon as possible|we have received|received your|thank you for (your|reaching|contacting|writing))/i.test(body)) return true
  return false
}

// Admin: read the Gmail inbox and find real replies to sent emails. Real reply -> lead "Replied", follow-ups stop.
export async function checkReplies({ clientId }) {
  const supabase = createClient()
  if (!(await canManage(supabase))) return { error: 'Only admins can check replies.' }
  const since = new Date(Date.now() - 60 * 86400000).toISOString()
  const { data: rows, error } = await supabase.from('outreach')
    .select('id, lead_id, client_id, file_kind, candidate_id, sent_at, status, channel, leads(business_name, email, status)')
    .eq('client_id', clientId).eq('channel', 'email').eq('status', 'sent').gte('sent_at', since).limit(400)
  if (error) return { error: 'Could not read sent emails.' }
  const sent = (rows || []).filter((o) => o.leads?.email)
  if (!sent.length) return { ok: true, checked: 0, replied: 0, auto: 0 }

  const { ImapFlow } = await import('imapflow')
  let replied = 0, auto = 0, checked = 0, bounced = 0
  const problems = []
  // one mailbox per group: company Gmail, your own resume Gmail, and each candidate's own Gmail
  const groups = [
    { kind: null, list: sent.filter((o) => o.file_kind !== 'resume') },
    { kind: 'resume', list: sent.filter((o) => o.file_kind === 'resume' && !o.candidate_id) },
    ...[...new Set(sent.filter((o) => o.candidate_id).map((o) => o.candidate_id))]
      .map((cid) => ({ kind: 'resume', cid, list: sent.filter((o) => o.candidate_id === cid) })),
  ]
  for (const g of groups) {
    const list = g.list
    if (!list.length) continue
    const picked = await accountForKind(supabase, g.kind, g.cid, clientId)
    if (picked.error) { problems.push(picked.error); continue }
    const acc = picked.acc
    const host = IMAP_HOSTS[acc.provider] || (acc.provider === 'other' ? String(acc.host).replace(/^smtp\./i, 'imap.') : IMAP_HOSTS.gmail)
    const client = new ImapFlow({ host, port: 993, secure: true, auth: { user: acc.email, pass: acc.pass }, logger: false })
    try {
      await client.connect()
      // candidates: bounces are kept out of their inbox, in the "Bounced" label (his Gmail filter does the same)
      const inFolder = new Set()
      if (g.cid) {
        await client.mailboxCreate(BOUNCE_LABEL).catch(() => {})
        try {
          const bl = await client.getMailboxLock(BOUNCE_LABEL)
          try {
            for (const o of list) {
              const ids = (await client.search({ from: 'mailer-daemon', body: o.leads.email.toLowerCase(), since: new Date(o.sent_at) }, { uid: true })) || []
              if (ids.length) inFolder.add(o.id)
            }
          } finally { bl.release() }
        } catch { /* no Bounced label yet */ }
      }
      const lock = await client.getMailboxLock('INBOX')
      try {
        for (const o of list) {
          checked++
          const addr = o.leads.email.toLowerCase()
          const domain = addr.split('@')[1]
          const after = new Date(o.sent_at)
          // bounce: "mailbox disabled", "address not found" -> stop follow-ups and flag the email
          const bounceIds = [
            ...((await client.search({ from: 'mailer-daemon', body: addr, since: after }, { uid: true })) || []),
            ...((await client.search({ from: 'postmaster', body: addr, since: after }, { uid: true })) || []),
            ...(domain ? ((await client.search({ from: `@${domain}`, subject: 'Undeliverable', since: after }, { uid: true })) || []) : []),
            ...(domain ? ((await client.search({ from: `@${domain}`, body: "couldn't be", since: after }, { uid: true })) || []) : []),
          ]
          if (bounceIds.length && g.cid) await client.messageMove([...new Set(bounceIds)], BOUNCE_LABEL, { uid: true }).catch(() => {})
          if (bounceIds.length || inFolder.has(o.id)) {
            bounced++
            await supabase.from('outreach').update({ status: 'no_reply' }).eq('id', o.id)
            await supabase.from('followups').update({ done: true }).eq('outreach_id', o.id).eq('done', false)
            const { data: ld } = await supabase.from('leads').select('notes').eq('id', o.lead_id).single()
            const note = `Email bounced (${addr} not working). Find another email or visit.`
            if (!String(ld?.notes || '').includes('Email bounced')) {
              await supabase.from('leads').update({ notes: [ld?.notes, note].filter(Boolean).join('\n'), updated_at: new Date().toISOString() }).eq('id', o.lead_id)
            }
            await supabase.from('agent_events').insert({ client_id: o.client_id, kind: 'clear', message: `${o.leads.business_name}: email bounced` })
            continue
          }
          let uids = (await client.search({ from: addr, since: after }, { uid: true })) || []
          if (!uids.length && domain && !FREE_MAIL.test(domain)) uids = (await client.search({ from: `@${domain}`, since: after }, { uid: true })) || []
          if (!uids.length) continue
          let real = null
          for await (const m of client.fetch(uids.slice(-10), { uid: true, envelope: true, internalDate: true, headers: true, bodyParts: ['1', 'TEXT'] }, { uid: true })) {
            if (m.internalDate && new Date(m.internalDate) < after) continue
            const parts = m.bodyParts ? [...m.bodyParts.values()].map((b) => b.toString('utf8')) : []
            const text = (parts[0] || parts[1] || '').slice(0, 3000)
            if (isAutoReply({ subject: m.envelope?.subject, headers: m.headers?.toString('utf8'), text })) { auto++; continue }
            real = m.internalDate ? new Date(m.internalDate).toISOString() : new Date().toISOString()
          }
          if (!real) continue
          replied++
          await supabase.from('outreach').update({ status: 'replied', replied_at: real }).eq('id', o.id)
          if (['new', 'approved', 'contacted'].includes(o.leads.status)) {
            await supabase.from('leads').update({ status: 'replied', updated_at: new Date().toISOString() }).eq('id', o.lead_id)
          }
          await supabase.from('followups').update({ done: true }).eq('outreach_id', o.id).eq('done', false)
          await supabase.from('agent_events').insert({ client_id: o.client_id, kind: 'reply', message: `${o.leads.business_name} replied` })
        }
      } finally { lock.release() }
      await client.logout()
    } catch (e) {
      problems.push(`${acc.email}: ${String(e?.message || e).slice(0, 120)}`)
      try { await client.close() } catch {}
    }
  }
  revalidatePath('/dashboard')
  return { ok: true, checked, replied, auto, bounced, problems }
}

// Admin: send a due follow-up from the same Gmail, as "Re:" to the first email. A second one is planned two weeks later.
export async function sendFollowup({ id, message }) {
  const supabase = createClient()
  if (!(await canManage(supabase))) return { error: 'Only admins can send follow-ups.' }
  const { data: f } = await supabase.from('followups').select('id, lead_id, client_id, outreach_id, draft_message, done').eq('id', id).single()
  if (!f) return { error: 'Follow-up not found.' }
  if (f.done) return { error: 'Already done.' }
  const { data: o } = await supabase.from('outreach').select('id, subject, file_kind, status, sender_name, candidate_id, leads(business_name, email, status, do_not_contact)').eq('id', f.outreach_id).single()
  if (!o) return { error: 'The first email was not found.' }
  if (o.status === 'replied' || ['replied', 'meeting', 'won', 'lost'].includes(o.leads?.status)) return { error: 'They already replied, so no follow-up is needed.' }
  if (o.leads?.do_not_contact) return { error: 'This business is on the do-not-contact list.' }
  const to = o.leads?.email
  if (!to) return { error: 'This lead has no email address.' }
  const picked = await accountForKind(supabase, o.file_kind, o.candidate_id, f.client_id)
  if (picked.error) return { error: picked.error }
  const acc = picked.acc
  const me = await senderOf(supabase, f.client_id)
  const text = String(message || f.draft_message || '').trim() || followupText({ kind: o.file_kind, name: o.leads?.business_name, me })
  const subject = o.subject ? (/^re:/i.test(o.subject) ? o.subject : `Re: ${o.subject}`) : `Following up, ${o.leads?.business_name || ''}`.trim()
  const { makeTransport } = await import('@/lib/mailAccounts')
  const name = o.file_kind === 'resume' ? (o.sender_name || acc.display_name) : (acc.display_name || o.sender_name)
  try {
    const t = await makeTransport({ host: acc.host, port: acc.port, user: acc.email, pass: acc.pass })
    await t.sendMail({ from: name ? { name, address: acc.email } : acc.email, to, subject, text, html: textToHtml(text) })
  } catch (e) {
    return { error: `${acc.email} did not send it: ${String(e?.message || e).slice(0, 160)}` }
  }
  const now = new Date().toISOString()
  await supabase.from('followups').update({ done: true, draft_message: text }).eq('id', id)
  const { count } = await supabase.from('followups').select('id', { count: 'exact', head: true }).eq('outreach_id', f.outreach_id)
  // resume emails: one follow-up only (about 2 to 3 weeks after), company emails keep a second round
  if ((count || 1) < MAX_FOLLOWUPS && o.file_kind !== 'resume') {
    await supabase.from('followups').insert({
      lead_id: f.lead_id, outreach_id: f.outreach_id, client_id: f.client_id,
      due_date: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
      draft_message: followupText({ kind: o.file_kind, name: o.leads?.business_name, round: 2, me }),
    })
  }
  await supabase.from('agent_events').insert({ client_id: f.client_id, kind: 'send', message: `Follow-up sent to ${o.leads?.business_name || 'lead'} (${now.slice(0, 10)})` })
  revalidatePath('/dashboard')
  return { ok: true }
}

// Email HTML: Arabic paragraphs right to left and right aligned, English paragraphs left to right
function textToHtml(text) {
  const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const paras = String(text || '').split(/\n{2,}/).map((p) => {
    const rtl = /^[^A-Za-z؀-ۿ]*[؀-ۿ]/.test(p)
    const style = rtl ? 'direction:rtl;text-align:right;' : 'direction:ltr;text-align:left;'
    const body = esc(p).replace(/\n/g, '<br>').replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>')
    return p.trim() === '* * *' ? '<hr style="border:0;border-top:1px solid #ddd;margin:18px 0">' : `<p dir="${rtl ? 'rtl' : 'ltr'}" style="${style}margin:0 0 14px">${body}</p>`
  })
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#222">${paras.join('')}</div>`
}

// KS Tech admin, or a person who made their own profile. Row security limits the second one to their own company.
async function canManage(supabase) {
  const { data: { user: me } } = await supabase.auth.getUser()
  if (!me) return false
  const { data: prof } = await supabase.from('profiles').select('role, client_id').eq('user_id', me.id).single()
  if (prof?.role === 'admin') return true
  if (!prof?.client_id) return false
  const { data: c } = await supabase.from('clients').select('*').eq('id', prof.client_id).single()
  return Boolean(c?.owner_id) && c.owner_id === me.id
}

// Who the emails are from: null = KS Tech (Kamran), otherwise the person who owns this profile
async function senderOf(supabase, clientId) {
  if (!clientId) return null
  const { data: c } = await supabase.from('clients').select('*').eq('id', clientId).single()
  if (!c?.owner_id) return null
  return { clientId: c.id, company: c.name, name: c.owner_name || c.name, phone: c.owner_phone || '', location: c.owner_location || c.base_area || 'Oman', niche: c.niche || '' }
}

async function isAdminUser(supabase) {
  const { data: { user: me } } = await supabase.auth.getUser()
  if (!me) return false
  const { data: prof } = await supabase.from('profiles').select('role').eq('user_id', me.id).single()
  return prof?.role === 'admin'
}

// Sending accounts: the one in Vercel (GMAIL_USER) plus any added on Settings > Email accounts
export async function mailReady() {
  const supabase = createClient()
  if (!(await canManage(supabase))) return { ready: false, accounts: [] }
  const { envAccount, canStore } = await import('@/lib/mailAccounts')
  const { data: { user } } = await supabase.auth.getUser()
  const { data: prof } = await supabase.from('profiles').select('client_id, role').eq('user_id', user.id).single()
  const own = prof?.role !== 'admin'
  const env = own ? null : envAccount()
  let mq = supabase.from('mail_accounts').select('id, email, display_name, provider, purpose')
  if (own) mq = mq.eq('client_id', prof.client_id)
  const { data } = await mq.order('created_at')
  const accounts = [...(env ? [{ id: 'env', email: env.email, display_name: null, provider: 'gmail', purpose: 'any' }] : []), ...(data || []).filter((a) => a.purpose !== 'candidate')]
  return { ready: accounts.length > 0, accounts, canAdd: canStore(), tableReady: Array.isArray(data) }
}

// Admin: connect another mailbox (email + app password). The connection is tested before it is saved.
export async function addMailAccount({ email, password, provider, displayName, host, port, purpose, consent }) {
  const supabase = createClient()
  if (!(await canManage(supabase))) return { error: 'Only admins can add email accounts.' }
  const { data: { user } } = await supabase.auth.getUser()
  const { data: prof } = await supabase.from('profiles').select('client_id, role').eq('user_id', user.id).single()
  const own = prof?.role !== 'admin'
  // a person's own mailbox is only connected after they tapped Allow
  if (own && consent !== true) return { error: 'Tap Allow to give permission first.' }
  const { PROVIDERS, canStore, encrypt, makeTransport } = await import('@/lib/mailAccounts')
  if (!canStore()) return { error: 'Add MAIL_SECRET in Vercel first (any long random text), then redeploy.' }
  const addr = clean(email, 120)?.toLowerCase()
  const pass = String(password || '').replace(/\s+/g, '')
  if (!addr || !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(addr)) return { error: 'Enter a valid email address.' }
  if (!pass) return { error: 'Enter the app password.' }
  const p = PROVIDERS[provider]
  const smtp = p ? { host: p.host, port: p.port } : { host: clean(host, 120), port: Number(port) || 587 }
  if (!smtp.host) return { error: 'Enter the SMTP server for this mailbox.' }
  if (!p && (!/^(?!.*\.(local|internal|localhost)$)([a-z0-9-]+\.)+[a-z]{2,}$/i.test(smtp.host) || ![25, 465, 587, 2525].includes(smtp.port))) return { error: 'That SMTP server or port does not look right.' }
  try {
    const t = await makeTransport({ ...smtp, user: addr, pass })
    await t.verify()
  } catch (e) {
    return { error: `Could not sign in to ${addr}: ${String(e?.message || e).slice(0, 140)}. Check the app password.` }
  }
  const { error } = await supabase.from('mail_accounts').upsert({
    email: addr, display_name: clean(displayName, 80), provider: p ? provider : 'other',
    smtp_host: smtp.host, smtp_port: smtp.port, secret: encrypt(pass),
    purpose: ['company', 'resume'].includes(purpose) ? purpose : 'any',
    ...(own ? { client_id: prof.client_id, consent_at: new Date().toISOString() } : {}),
  }, { onConflict: 'email' })
  if (error && own) return { error: 'This email could not be saved. It may already be connected to another profile.' }
  if (error) return { error: /relation|does not exist/i.test(error.message) ? 'Run the email accounts SQL in Supabase first.' : 'Could not save the account.' }
  revalidatePath('/dashboard')
  return { ok: true }
}

// Admin: what an account is used for: 'company' (portfolio and company emails), 'resume' (job applications) or 'any'
export async function setMailPurpose({ id, purpose }) {
  const supabase = createClient()
  if (!(await canManage(supabase))) return { error: 'Only admins can change email accounts.' }
  const p = ['company', 'resume'].includes(purpose) ? purpose : 'any'
  const { error } = await supabase.from('mail_accounts').update({ purpose: p }).eq('id', id)
  if (error) return { error: 'Could not save.' }
  return { ok: true }
}

// Admin: change the sender name of a connected account (no app password needed)
export async function setSenderName({ id, name }) {
  const supabase = createClient()
  if (!(await canManage(supabase))) return { error: 'Only admins can change email accounts.' }
  const n = String(name || '').trim().slice(0, 80)
  if (!n) return { error: 'Pick a sender name.' }
  const { error } = await supabase.from('mail_accounts').update({ display_name: n }).eq('id', id)
  if (error) return { error: 'Could not save the sender name.' }
  revalidatePath('/dashboard')
  return { ok: true }
}

export async function removeMailAccount({ id }) {
  const supabase = createClient()
  if (!(await canManage(supabase))) return { error: 'Only admins can remove email accounts.' }
  const { error } = await supabase.from('mail_accounts').delete().eq('id', id)
  if (error) return { error: 'Could not remove the account.' }
  revalidatePath('/dashboard')
  return { ok: true }
}

// Admin: send an approved email from the chosen account, with its file attached, then record it as sent
export async function sendEmailNow({ id, accountId }) {
  const supabase = createClient()
  if (!(await canManage(supabase))) return { error: 'Only admins can send emails.' }
  const { envAccount, decrypt } = await import('@/lib/mailAccounts')

  const { data: o, error } = await supabase.from('outreach').select('*, leads(business_name, email, website, do_not_contact)').eq('id', id).single()
  if (error || !o) return { error: 'Email not found.' }
  if (o.status !== 'approved') return { error: o.status === 'sent' ? 'Already sent.' : 'Approve this email first.' }
  if (o.channel !== 'email') return { error: 'This one is a WhatsApp message.' }
  const to = o.leads?.email
  if (!to) return { error: 'This lead has no email address.' }
  if (o.leads?.do_not_contact) return { error: 'This business is on the do-not-contact list.' }
  const { emailMatch } = await import('@/lib/emailMatch')
  if (['mismatch', 'fake'].includes(emailMatch(to, o.leads?.business_name, o.leads?.website))) {
    return { error: `${to} looks like another company's or a sample email, not ${o.leads?.business_name}'s. Fix the email on the lead first.` }
  }
  // the email's domain must exist and accept mail (catches guessed addresses like name@wrongdomain.com)
  try {
    const dns = await import('dns')
    const mx = await dns.promises.resolveMx(to.split('@')[1]).catch((e) => (['ENOTFOUND', 'ENODATA', 'ESERVFAIL'].includes(e?.code) ? [] : null))
    if (Array.isArray(mx) && mx.length === 0) return { error: `${to} cannot receive email (the domain ${to.split('@')[1]} has no mailbox). Fix the email on the lead or reject this one.` }
  } catch { /* DNS check not possible, send anyway */ }
  // an address that bounced before is not used again
  const { data: bounced } = await supabase.from('leads').select('id').eq('email', to).ilike('notes', '%Email bounced%').limit(1)
  if (bounced?.length) return { error: `${to} bounced before. Find another email for this company or reject it.` }
  // file details: in the outreach row, or saved next to the file in storage
  if (!o.attachment_url) {
    try {
      const r = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/portfolios/${o.client_id}/outreach/${o.id}.json`, { cache: 'no-store' })
      if (r.ok) Object.assign(o, await r.json())
    } catch { /* no file for this email */ }
  }

  const picked = await accountForKind(supabase, o.file_kind, o.candidate_id, o.client_id)
  if (picked.error) return { error: picked.error }
  const acc = picked.acc
  // candidates: check the mailbox really exists first, so no "address not found" lands in his inbox
  if (o.candidate_id) {
    const v = await verifyMailbox(to)
    if (v === 'bad') {
      const { data: ld } = await supabase.from('leads').select('notes').eq('id', o.lead_id).single()
      const note = `Email bounced (${to} checked before sending: mailbox does not exist). Find another email or visit.`
      if (!String(ld?.notes || '').includes('Email bounced')) await supabase.from('leads').update({ notes: [ld?.notes, note].filter(Boolean).join('\n'), updated_at: new Date().toISOString() }).eq('id', o.lead_id)
      return { error: `${to} does not exist (checked before sending). Not sent, so nothing reaches the candidate. Find another email or reject this one.` }
    }
  }

  const attachments = []
  if (o.attachment_url) {
    const base = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/portfolios/`
    if (!String(o.attachment_url).startsWith(base)) return { error: 'The attached file is not from this dashboard.' }
    const res = await fetch(o.attachment_url)
    if (!res.ok) return { error: 'The attached file could not be opened. Upload it again.' }
    attachments.push({ filename: o.attachment_name || 'attachment.pdf', content: Buffer.from(await res.arrayBuffer()), contentType: res.headers.get('content-type') || undefined })
  }
  const { makeTransport } = await import('@/lib/mailAccounts')
  const name = o.file_kind === 'resume' ? (o.sender_name || acc.display_name) : (acc.display_name || o.sender_name)
  try {
    const t = await makeTransport({ host: acc.host, port: acc.port, user: acc.email, pass: acc.pass })
    await t.sendMail({ from: name ? { name, address: acc.email } : acc.email, to, subject: o.subject || '', text: o.message_draft || '', html: textToHtml(o.message_draft || ''), attachments })
  } catch (e) {
    return { error: `${acc.email} did not send it: ${String(e?.message || e).slice(0, 160)}` }
  }
  await supabase.from('agent_events').insert({ client_id: o.client_id, kind: 'send', message: `Sent from ${acc.email}` })
  return markSent({ id })
}

// Admin: rebuild resume / portfolio emails so each one is written for its own company
// (name, type, reason, greeting for HR / GM / admin), with the file attached. They go back to drafts for approval.
export async function rewriteFileEmails({ clientId, attachment }) {
  const supabase = createClient()
  if (!(await canManage(supabase))) return { error: 'Only admins can rewrite emails.' }
  const file = cleanAttachment(attachment, await senderOf(supabase, clientId))
  if (!file) return { error: 'Upload and analyze the resume or portfolio on Find customers first.' }
  const { contactOf } = await import('@/lib/emailFinder')
  const { emailMatch } = await import('@/lib/emailMatch')
  // reasons saved by older searches, turned into "needs ..." phrases
  const OLD_WHY = { 'Large campus IT and network teams': 'staff for campus IT and networks', 'IT infrastructure and support teams': 'IT infrastructure and support staff',
    'IT for guest Wi-Fi, POS and systems': 'IT staff for guest Wi-Fi, POS and systems', 'Company IT support and administration': 'IT support and administration' }
  let wrong = 0
  const { data: rows, error } = await supabase.from('outreach')
    .select('id, status, channel, file_kind, candidate_id, message_draft, leads(business_name, email, website, category, suggested_service, why_chosen)')
    .eq('client_id', clientId).in('status', ['draft', 'approved']).eq('channel', 'email')
  if (error) return { error: 'Could not load the emails.' }
  const isFileEmail = (o) => o.file_kind || /\/portfolios\/|\[your name\]|Please find (my CV|our company profile)/.test(o.message_draft || '')
  let done = 0
  // only emails of this file's kind: a resume never goes into a company email, or the other way round
  const sameKind = (o) => o.file_kind ? o.file_kind === file.kind
    : file.kind === 'resume' ? /\bCV\b|resume|apply/i.test(o.message_draft || '') : /company profile/i.test(o.message_draft || '')
  const sameOwner = (o) => file.kind !== 'resume' || (o.candidate_id || null) === (file.candidateId || null)
  for (const o of (rows || []).filter(isFileEmail).filter(sameKind).filter(sameOwner)) {
    const l = o.leads || {}
    if (!l.business_name) continue
    const type = String(l.category || '').replace(/_/g, ' ')
    if (['mismatch', 'fake'].includes(emailMatch(l.email, l.business_name, l.website))) wrong++
    const why = OLD_WHY[l.suggested_service] || l.suggested_service
    const msg = fileMessage({ file, name: l.business_name, contact: contactOf(l.email), type, why })
    const { error: uErr } = await supabase.from('outreach').update({
      subject: msg.subject, message_draft: msg.body, status: 'draft', reviewed_at: null,
      attachment_url: file.url, attachment_name: file.fileName, sender_name: file.person || null, file_kind: file.kind,
    }).eq('id', o.id)
    if (!uErr) done++
  }
  if (done) await supabase.from('agent_events').insert({ client_id: clientId, kind: 'draft', message: `${done} emails rewritten for each company, waiting for approval` })
  revalidatePath('/dashboard')
  return { ok: true, done, wrong }
}

// Admin: turn one WhatsApp sales draft (written by mistake in a resume search) into a resume email:
// find the company's email for a resume (HR / GM), then write the cover letter with the resume attached.
export async function rescueToResume({ id, attachment }) {
  const supabase = createClient()
  if (!(await canManage(supabase))) return { error: 'Only admins can do this.' }
  let file = cleanAttachment(attachment)
  if (!file || file.kind !== 'resume') return { error: 'Pick your resume on Find jobs first.' }
  const { data: o } = await supabase.from('outreach')
    .select('id, client_id, status, channel, file_kind, lead_id, leads(id, business_name, website, area, phone, email, category, suggested_service)')
    .eq('id', id).single()
  if (!o || o.status !== 'draft' || o.channel !== 'whatsapp' || o.file_kind) return { skip: true }
  file = cleanAttachment(attachment, await senderOf(supabase, o.client_id))
  const l = o.leads || {}
  // country from the phone code (Dubai +971 etc.), else Oman
  const { COUNTRIES } = await import('@/lib/countries')
  const d = String(l.phone || '').split(/[;,/|]/)[0].replace(/[^\d+]/g, '')
  const intl = /^(\+|00)/.test(d) ? d.replace(/^(\+|00)/, '') : ''
  const c = intl ? [...COUNTRIES].sort((a, b) => String(b.dial).length - String(a.dial).length).find((x) => x.dial && intl.startsWith(String(x.dial))) : null
  let email = l.email
  let r = null
  if (!email) {
    const { findEmail } = await import('@/lib/emailFinder')
    try { r = await findEmail({ name: l.business_name, website: l.website || null, area: l.area || '', role: 'resume', country: c?.code || 'OM' }) } catch { r = null }
    email = r?.email ? String(r.email).toLowerCase() : null
  }
  if (!email) return { none: true }
  if (!l.email) {
    await supabase.from('leads').update({ email, email_source: clean([r?.contact ? `${r.contact} email` : null, r?.how, r?.from].filter(Boolean).join(': '), 300), updated_at: new Date().toISOString() }).eq('id', l.id)
  }
  const { contactOf } = await import('@/lib/emailFinder')
  const msg = fileMessage({ file, name: l.business_name, contact: contactOf(email), type: String(l.category || '').replace(/_/g, ' '), why: l.suggested_service })
  const { error } = await supabase.from('outreach').update({
    channel: 'email', subject: msg.subject, message_draft: msg.body,
    attachment_url: file.url, attachment_name: file.fileName, sender_name: file.person || null, file_kind: 'resume', candidate_id: file.candidateId || null,
  }).eq('id', o.id).eq('status', 'draft')
  if (error) return { error: 'Could not save the new email.' }
  revalidatePath('/dashboard')
  return { ok: true, email }
}

// Client (or admin): after sending an approved email from their own mailbox, record it
export async function clientMarkSent({ id }) {
  const supabase = createClient()
  const { data, error } = await supabase.rpc('client_mark_sent', { p_id: id })
  if (error || data !== 'ok') return { error: 'Could not mark as sent. Refresh and try again.' }
  revalidatePath('/dashboard')
  return { ok: true }
}

// Admin: switch the live agent indicator on / off for a real client
export async function startAgentRun({ clientId, step }) {
  const supabase = createClient()
  const text = (step || '').trim() || 'Searching for new businesses'
  const { data, error } = await supabase
    .from('agent_runs')
    .insert({ client_id: clientId, status: 'running', current_step: text })
    .select('id')
    .single()
  if (error) return { error: 'Only admins can start the agent.' }
  await supabase.from('agent_events').insert({ client_id: clientId, run_id: data.id, kind: 'start', message: `Agent started: ${text}` })
  revalidatePath('/dashboard')
  return { ok: true, runId: data.id }
}

export async function finishAgentRun({ runId, clientId, summary }) {
  const supabase = createClient()
  const text = (summary || '').trim() || 'Run completed'
  const { error } = await supabase
    .from('agent_runs')
    .update({ status: 'completed', finished_at: new Date().toISOString(), current_step: null, summary: text })
    .eq('id', runId)
  if (error) return { error: 'Only admins can finish the agent run.' }
  await supabase.from('agent_events').insert({ client_id: clientId, run_id: runId, kind: 'done', message: text })
  revalidatePath('/dashboard')
  return { ok: true }
}

// Demo company only: guided demo steps (reset, find, draft, send, replies, results)
export async function demoAction(action, clientId) {
  const allowed = ['reset', 'find', 'draft', 'send', 'replies', 'results']
  if (!allowed.includes(action)) return { error: 'Unknown demo step.' }
  const supabase = createClient()
  const { data, error } = await supabase.rpc('demo_action', { p_action: action, p_client: clientId })
  if (error || data !== 'ok') return { error: 'Demo steps only work on a demo company.' }
  revalidatePath('/dashboard')
  return { ok: true }
}

// Demo company only: put the top demo leads in the viewer's current area (area name only, never coordinates)
export async function demoSetArea(area, clientId) {
  const supabase = createClient()
  const { data, error } = await supabase.rpc('demo_set_area', { p_area: String(area || '').slice(0, 60), p_client: clientId })
  if (error || data !== 'ok') return { error: 'Could not set the demo area.' }
  revalidatePath('/dashboard')
  return { ok: true }
}

// Client or admin: how far the agent should search (0 = nearby, else +km)
export async function setSearchRadius({ clientId, km }) {
  const supabase = createClient()
  const { data, error } = await supabase.rpc('set_search_radius', { p_client: clientId, p_km: km })
  if (error || data !== 'ok') return { error: 'Could not change the search area.' }
  revalidatePath('/dashboard')
  return { ok: true }
}

// Demo company only: expanding the radius finds more businesses further out
export async function demoExpand(km, clientId) {
  const supabase = createClient()
  const { data, error } = await supabase.rpc('demo_expand', { p_km: km, p_client: clientId })
  if (error || data !== 'ok') return { error: 'Could not expand the demo search.' }
  revalidatePath('/dashboard')
  return { ok: true }
}

// Demo company only: approve and "send" drafted emails
export async function demoSend(ids) {
  const supabase = createClient()
  const { data, error } = await supabase.rpc('demo_send', { p_ids: ids })
  if (error || data < 0) return { error: 'Sending is only simulated for demo companies.' }
  revalidatePath('/dashboard')
  return { ok: true, sent: data }
}

// Demo login only: switch between the demo companies
export async function switchDemo(slug) {
  const supabase = createClient()
  const { data, error } = await supabase.rpc('switch_demo', { p_slug: slug })
  if (error || data !== 'ok') return { error: 'Could not switch demo.' }
  revalidatePath('/dashboard')
  return { ok: true }
}

export async function updateProfile(formData) {
  const supabase = createClient()
  const userId = formData.get('user_id')
  const role = formData.get('role') === 'admin' ? 'admin' : 'client'
  const clientId = formData.get('client_id') || null
  await supabase.from('profiles').update({ role, client_id: clientId }).eq('user_id', userId)
  revalidatePath('/admin')
}

export async function addClient(formData) {
  const supabase = createClient()
  const name = String(formData.get('name') || '').trim()
  const slug = String(formData.get('slug') || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
  if (!name || !slug) return
  await supabase.from('clients').insert({ name, slug })
  revalidatePath('/admin')
}

// Admin: add a company from the dashboard. Returns its slug so the dashboard can open it.
export async function addCompany({ name, niche, area }) {
  const supabase = createClient()
  const n = clean(name, 120)
  if (!n) return { error: 'Type the company name.' }
  const base = n.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'company'
  let slug = base
  for (let i = 2; i < 50; i++) {
    const { data } = await supabase.from('clients').select('id').eq('slug', slug).maybeSingle()
    if (!data) break
    slug = `${base}-${i}`
  }
  const { error } = await supabase.from('clients').insert({
    name: n, slug, niche: clean(niche, 60), base_area: clean(area, 80) || 'Al Khuwair, Muscat',
    description: niche ? `${n}, a ${clean(niche, 60)} business` : null,
  })
  if (error) return { error: 'Only admins can add companies.' }
  revalidatePath('/dashboard')
  return { ok: true, slug }
}

// Client or admin: mark a follow-up done / not done
export async function completeFollowup({ id, done = true }) {
  const supabase = createClient()
  const { data, error } = await supabase.rpc('complete_followup', { p_id: id, p_done: done })
  if (error || data !== 'ok') return { error: 'Could not update the follow-up.' }
  revalidatePath('/dashboard')
  return { ok: true }
}

// Client or admin: put a lead on the do-not-contact list (admin can also take it off)
export async function setDoNotContact({ id, on, reason }) {
  const supabase = createClient()
  const { data, error } = await supabase.rpc('set_do_not_contact', {
    p_lead: id,
    p_on: Boolean(on),
    p_reason: String(reason || '').slice(0, 200) || null,
  })
  if (!error && data === 'admin_only' && !on && await canManage(supabase)) {
    const { data: row } = await supabase.from('leads').update({ do_not_contact: false, dnc_reason: null, dnc_at: null, updated_at: new Date().toISOString() }).eq('id', id).select('id')
    if (row?.length) { revalidatePath('/dashboard'); return { ok: true } }
  }
  if (error || data !== 'ok') {
    const reasons = {
      admin_only: 'Only KS Tech can take a business off the do-not-contact list.',
      forbidden: 'You can only change leads of your own company.',
    }
    return { error: reasons[data] || 'Could not save. Refresh and try again.' }
  }
  revalidatePath('/dashboard')
  return { ok: true }
}

// Admin or client: save the current area (name only, never coordinates) as the search base
export async function setBaseArea({ clientId, area }) {
  const supabase = createClient()
  const { data, error } = await supabase.rpc('set_base_area', { p_client: clientId, p_area: String(area || '').slice(0, 60) })
  if (error || data !== 'ok') return { error: 'Could not save your area.' }
  revalidatePath('/dashboard')
  return { ok: true }
}

// Admin: the duplicate warning was wrong, clear it
export async function clearDuplicate({ id }) {
  const supabase = createClient()
  const { data, error } = await supabase.rpc('clear_duplicate', { p_lead: id })
  if ((error || data !== 'ok') && await canManage(supabase)) {
    const { data: row } = await supabase.from('leads').update({ duplicate_of: null }).eq('id', id).select('id')
    if (row?.length) { revalidatePath('/dashboard'); return { ok: true } }
  }
  if (error || data !== 'ok') return { error: 'Only admins can clear this.' }
  revalidatePath('/dashboard')
  return { ok: true }
}

// Admin: save the outreach mailbox checklist for a company
export async function saveMailboxSetup(input) {
  const supabase = createClient()
  const row = {
    client_id: input.clientId,
    outreach_email: String(input.outreach_email || '').trim().slice(0, 120) || null,
    provider: String(input.provider || '').trim().slice(0, 60) || null,
    mailbox_created: Boolean(input.mailbox_created),
    spf: Boolean(input.spf),
    dkim: Boolean(input.dkim),
    dmarc: Boolean(input.dmarc),
    test_passed: Boolean(input.test_passed),
    notes: String(input.notes || '').trim().slice(0, 500) || null,
    updated_at: new Date().toISOString(),
  }
  const { error } = await supabase.from('mailbox_setup').upsert(row, { onConflict: 'client_id' })
  if (error) return { error: 'Only admins can change the email setup.' }
  revalidatePath('/dashboard')
  return { ok: true }
}

const clean = (v, max = 300) => {
  const t = String(v ?? '').trim()
  return t ? t.slice(0, max) : null
}

// Admin: check for possible duplicates before adding a lead
export async function checkDuplicates({ clientId, name, phone, email }) {
  const supabase = createClient()
  const { data, error } = await supabase.rpc('find_duplicate_leads', {
    p_client: clientId, p_name: name || '', p_phone: phone || '', p_email: email || '',
  })
  if (error) return { error: 'Could not check for duplicates.' }
  return { ok: true, matches: data || [] }
}

// Admin: add a lead from the dashboard
export async function addLead(input) {
  const supabase = createClient()
  const name = clean(input.business_name, 120)
  if (!name) return { error: 'Business name is required.' }
  const service = ['leadgen', 'quotes', 'booking'].includes(input.service) ? input.service : 'leadgen'
  const score = Number(input.score)
  const row = {
    client_id: input.clientId,
    service,
    business_name: name,
    category: clean(input.category, 60)?.toLowerCase().replace(/\s+/g, '_') || null,
    area: clean(input.area, 60),
    phone: clean(input.phone, 30),
    whatsapp: clean(input.whatsapp, 30),
    email: clean(input.email, 120)?.toLowerCase() || null,
    website: clean(input.website, 200),
    google_maps_url: clean(input.google_maps_url, 400),
    source: clean(input.source, 60) || 'google_maps',
    problem_found: clean(input.problem_found, 200),
    problem_evidence: clean(input.problem_evidence, 400),
    suggested_service: clean(input.suggested_service, 200),
    why_chosen: clean(input.why_chosen, 500),
    score: Number.isFinite(score) && score >= 1 && score <= 10 ? Math.round(score) : null,
    status: 'new',
  }
  const { data, error } = await supabase.from('leads').insert(row).select('id, ref_code, duplicate_of, do_not_contact').single()
  if (error) return { error: 'Could not add the lead. Only admins can add leads.' }
  await supabase.from('agent_events').insert({ client_id: input.clientId, kind: 'find', message: `New lead added: ${name}` })
  revalidatePath('/dashboard')
  return { ok: true, lead: data }
}

// Ready-made first messages for businesses found by the live search (the client still approves each one)
// Message from the client's business to a likely buyer (audience search)
// Resume / company portfolio uploaded on Find customers. Only files in our own storage bucket are accepted.
function cleanAttachment(a, me = null) {
  if (!a || !['resume', 'portfolio'].includes(a.kind)) return null
  const base = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/portfolios/`
  const url = String(a.url || '')
  if (!url.startsWith(base) || url.length > 500) return null
  const an = a.analysis || {}
  const cid = a.kind === 'resume' && /^[0-9a-f-]{36}$/i.test(String(a.candidateId || '')) ? a.candidateId : null
  return {
    candidateId: cid,
    kind: a.kind, url, fileName: clean(a.name, 120) || 'file',
    // your own resumes always go out as Kamran Zia Siddiquee; candidates keep their own name
    person: a.kind === 'resume' && !cid ? (me ? me.name : 'Kamran Zia Siddiquee') : (clean(an.person, 80) || (me ? me.company : null)), headline: clean(an.headline, 120), niche: clean(an.niche, 60),
    role: a.kind === 'resume' ? clean(a.role, 60) : '',
    phone: me ? me.phone : clean(an.phone, 30), location: me ? me.location : clean(an.location, 80), me,
    services: (Array.isArray(an.services) ? an.services : []).map((x) => clean(x, 1000)).filter(Boolean),
    // keep only clean points: no title lines with "|", no broken half sentences
    highlights: (Array.isArray(an.highlights) ? an.highlights : []).map((h) => clean(h, 160)).filter(Boolean)
      .filter((h) => !h.includes('|') && /^[A-Z0-9]/.test(h) && !/^[\w-]{1,12}\.\s/.test(h)).slice(0, 4),
  }
}

// A short cover letter for each company: its name, its type, why it fits, and the points from the file
// "schools" -> "a school", "oil and gas" -> "an oil and gas company"
const COMPANY_WORDS = /^(logistics|oil and gas|construction and contracting|manpower and recruitment|printing and signage|furniture and interiors|event companies|rent a car)$/
function oneOf(type) {
  const t = String(type || '').toLowerCase().trim()
  if (!t || /^(business|businesses|office|offices|company office)$/.test(t)) return null
  let one = t === 'rent a car' ? 'car rental company' : t === 'event companies' ? 'event company' : t === 'car businesses' ? 'car business'
    : COMPANY_WORDS.test(t) ? `${t} company` : t.endsWith('ies') ? t.slice(0, -3) + 'y' : t.endsWith('s') && !t.endsWith('ss') ? t.slice(0, -1) : t
  one = one.replace("men's barber", "men's barber shop")
  return `${/^[aeiou]/.test(one) && !/^(uni|use|usu|eu|one)/.test(one) ? 'an' : 'a'} ${one}`
}
// lower-case the first letter only when it is a normal word (keeps IT, CCTV, HSE)
const lowFirst = (t) => /^[A-Z][a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t

// A short cover letter for each company: its name, its type, why it fits, and the points from the file
// Company name for an English email: drop Arabic script and leftover separators
function englishName(n) {
  const t = String(n || '').replace(/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]+/g, ' ')
    .replace(/\s+/g, ' ').replace(/^[\s,\-–|:()]+|[\s,\-–|:(]+$/g, '').replace(/\(\s*\)/g, '').trim()
  return t || String(n || '').trim()
}

// No dashes anywhere in emails: they read as machine written
const noDash = (t) => String(t || '').replace(/\s*[‒–—―]\s*/g, ', ').replace(/\s+-\s+/g, ', ').replace(/^[\s,\-•*·]+/, '').replace(/,\s*,/g, ',').trim()
// same company always gets the same wording, different companies get different wording
const pickFor = (key, list) => list[[...String(key || '')].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % list.length]
// points from the file as easy sentences, not a bullet list
const asSentences = (list) => list.slice(0, 3).map((h) => { const t = noDash(h).replace(/[.;:,]+$/, ''); return t ? t[0].toUpperCase() + t.slice(1) + '.' : '' }).filter(Boolean).join(' ')

// Software named after the lead's own field: [match, English, Arabic (list form, fits after a colon)]
const SOFTWARE_FOR = [
  [/universit/i, 'a university ERP, student portal and admissions CRM', 'نظام لإدارة الجامعة وبوابة للطلاب ونظام لإدارة القبول والتسجيل'],
  [/college|institute|academy|training|language cent/i, 'a college management system, student portal and course CRM', 'نظام لإدارة الكلية وبوابة للطلاب ونظام لإدارة التسجيل في الدورات'],
  [/school|nursery|kindergarten/i, 'a school management system with fees, attendance and a parent portal', 'نظام لإدارة المدرسة يشمل الرسوم والحضور وبوابة لأولياء الأمور'],
  [/dental|dentist/i, 'a dental clinic ERP, patient CRM and online booking', 'نظام لإدارة عيادة الأسنان ونظام لإدارة المرضى والحجز الإلكتروني'],
  [/clinic|medical|hospital|health|pharmac|physio|polyclinic/i, 'a clinic ERP, patient CRM and online booking', 'نظام لإدارة العيادة ونظام لإدارة المرضى والحجز الإلكتروني'],
  [/restaurant|cafe|coffee|bakery|bakeries|food|kitchen|sweets|catering/i, 'a table booking system, POS and restaurant ERP', 'نظام لحجز الطاولات ونظام نقاط البيع ونظام لإدارة المطعم'],
  [/hotel|guest house|resort|suites/i, 'a hotel booking system, guest CRM and hotel ERP', 'نظام لحجز الغرف ونظام لإدارة النزلاء ونظام لإدارة الفندق'],
  [/contract|construct|engineering|building/i, 'a contracting ERP with project, site and subcontractor management', 'نظام لإدارة المقاولات يشمل المشاريع والمواقع ومقاولي الباطن'],
  [/logistic|cargo|courier|shipping|transport|freight/i, 'a logistics ERP with fleet tracking and delivery management', 'نظام لإدارة الخدمات اللوجستية يشمل تتبع الأسطول وإدارة التوصيل'],
  [/manpower|recruit/i, 'a recruitment CRM and an HR and payroll ERP', 'نظام لإدارة التوظيف ونظام للموارد البشرية والرواتب'],
  [/travel|tour/i, 'a booking system and travel CRM', 'نظام للحجوزات ونظام لإدارة علاقات العملاء'],
  [/real estate|propert/i, 'a property management system and sales CRM', 'نظام لإدارة العقارات ونظام لإدارة المبيعات'],
  [/rent a car|car |cars|garage|motor|auto|tyre|car wash/i, 'a workshop or rental management system with customer CRM', 'نظام لإدارة الورشة أو التأجير ونظام لإدارة العملاء'],
  [/supermarket|grocery|hypermarket|mart\b|market|store|shop|trading|furnitur|furnish/i, 'POS, stock control and a trading ERP', 'نظام نقاط البيع وإدارة المخزون ونظام لإدارة الأعمال التجارية'],
]
function softwareFor(name, type) {
  // the company's own name decides first ("Middle East College" is a college), then the searched type
  const hit = SOFTWARE_FOR.find(([re]) => re.test(name || '')) || SOFTWARE_FOR.find(([re]) => re.test(type || ''))
  return hit ? { en: hit[1], ar: hit[2] } : { en: 'an ERP and CRM built around how your business works', ar: 'أنظمة تخطيط موارد المؤسسات (ERP) وإدارة علاقات العملاء (CRM) المصممة وفق طريقة عملكم' }
}

const HAS_ARABIC = /[\u0600-\u06FF]/

function fileMessage({ file, name: rawName, contact, type, why, attached = true }) {
  const name = noDash(englishName(rawName))
  // portfolio emails end with the name from the file only; resume emails carry name, mobile and location
  const who = noDash(file.person || '')
  const dear = contact === 'HR' ? 'Dear Hiring Team' : contact === 'General manager' ? 'Dear General Manager' : contact === 'Administrator' ? 'Dear Administrator' : 'Dear Sir or Madam'
  const kindOf = oneOf(type)
  const reason = noDash(lowFirst(String(why || '').replace(/\.$/, '').replace(/^(needs|hires)\s+/i, '').trim()))
  const generic = /^(people with this experience|these services)$/i.test(reason)
  const head = file.headline ? noDash(lowFirst(file.headline.replace(/^an? /i, ''))) : ''
  const aHead = head ? `${/^[aeiou]/i.test(head) ? 'an' : 'a'} ${head}` : ''
  const snapshot = asSentences(file.highlights || [])

  if (file.kind === 'resume') {
    const sign = ['Best regards,', who || '[Your full name]', file.phone ? `Mobile: ${noDash(file.phone)}` : 'Mobile: [your mobile number]', file.location ? `Location: ${noDash(file.location)}` : 'Location: [your city, country]'].join('\n')
    // A proper cover letter: purpose, experience, fit for this employer, availability, request for interview
    // the field from the headline: "IT operations and infrastructure professional" -> "IT operations and infrastructure"
    // your own resume always says Muscat (the file says "Al Khuwair, Muscat, Oman"); a candidate's uses the city before the country
    const parts = String(file.location || '').split(',').map((x) => x.trim()).filter(Boolean)
    const city = !file.candidateId && !file.me ? 'Muscat' : noDash(parts.length > 1 ? parts[parts.length - 2] : parts[0] || '')
    const field = head.replace(/^(an?|the)\s+/i, '').replace(/\s+(professional|specialist|expert|practitioner|leader|manager|consultant)s?$/i, '').trim()
    // Program or project manager resumes apply as "IT Operations / Program Manager" and get a delivery paragraph
    // a job title picked on Find jobs wins: the letter applies for exactly that position
    const picked = noDash(file.role || '')
    const pm = picked ? /\b(program|programme|project)\s+manag/i.test(picked) : /\b(program|programme|project)\s+manag/i.test(`${file.headline || ''} ${(file.highlights || []).join(' ')}`)
    const title = picked || (pm ? 'IT Operations / Program Manager' : (field ? field.replace(/^./, (c) => c.toUpperCase()) : ''))
    const role = picked ? `the position of ${picked}` : pm ? 'an IT Operations or Program Manager position' : (field ? `a role in ${field}` : 'a suitable position')
    // a paragraph written for the job title applied for
    const ROLE_PARA = [
      [/rag|llm/i, 'On the AI side, I build applications on large language models that answer from a company\'s own documents and data (RAG), with search, clear sources and sensible limits, and I connect them to real business systems so people can use them every day.'],
      [/\bai\b|artificial intelligence|prompt|automation/i, 'As an AI developer, I build practical AI tools that save real time: assistants and agents that find leads, write and send emails, read and convert documents, and report results, using Next.js, Supabase and AI models from OpenAI and Groq. I use AI-assisted development to deliver working, tested software quickly, and I always keep a person in control of what the AI does.'],
      [/business analy|systems analy/i, 'As a business analyst, I work closely with users and management to understand how the work is really done, write clear requirements, map and improve processes, and make sure the systems delivered match what the business needs. I am comfortable turning detailed findings into simple reports for decision makers.'],
      [/network|infrastructure|system admin/i, 'On the network and infrastructure side, I have designed, run and supported networks, servers and Wi-Fi across a large campus, kept services available, handled faults quickly and planned upgrades with minimal disruption to users.'],
      [/it support|help ?desk|service desk|desktop|technical support/i, 'In IT support, I make sure every user gets a quick and friendly fix, whether it is a laptop, printer, email or network issue, and I keep problems from coming back by finding the real cause and documenting the solution.'],
      [/it operations|it manag|head of it|operations manag|it coordinator|it supervisor/i, 'In IT operations, I have coordinated between management and the network, data centre, security, software and administration teams, kept daily operations running smoothly, and delivered projects on time with clear ownership and reporting.'],
      [/train|teach|lecturer|instructor/i, 'As a trainer, I have prepared staff and students for Microsoft and Cisco certifications, and I explain technical subjects in a simple, practical way that people remember and use.'],
    ]
    // these paragraphs describe your own background, so a candidate's letter never gets them
    const roleHit = picked && !file.candidateId && !file.me ? ROLE_PARA.find(([re]) => re.test(picked)) : null
    const delivery = pm
      ? 'As a program manager, I plan and lead rollouts from start to finish: requirements gathering, phased delivery around fixed deadlines, risk and fallback planning, vendor coordination, testing, go-live and user training. Every task has a clear owner, and progress is tracked and reported daily.'
      : roleHit ? roleHit[1] : ''
    const intro = pm ? 'an IT operations and program management professional' : aHead
    const opening = pickFor(name, [
      `I am writing to apply for ${role} at ${name}. ${who ? `I am ${who}` : 'I am'}${intro ? `, ${intro}` : ''}, and I would welcome the opportunity to contribute to your team, whether through a current vacancy or a future opening.`,
      `Please accept this letter as my application for ${role} at ${name}. ${who ? `I am ${who}` : 'I am'}${intro ? `, ${intro}` : ''}, and I am keen to bring my experience to your organisation in a current or upcoming position.`,
    ])
    const experience = snapshot
      ? `Some highlights of my background: ${snapshot}`
      : 'Over my career I have built strong, practical experience that I believe matches the needs of your organisation.'
    const fit = kindOf && reason && !generic
      ? pickFor(name + 'fit', [
        `As ${kindOf}, ${name} relies on ${reason}. This is the area where I have delivered results throughout my career, and I am confident I can add value from my first day.`,
        `I understand that ${kindOf} such as ${name} depends on ${reason}. My background has prepared me well for this, and I would bring reliability, ownership and a calm approach to your team.`,
      ])
      : `I have followed the work of ${name} with interest, and I am confident that my experience, reliability and commitment would make a positive contribution to your team.`
    const avail = 'I am available to join immediately, and I am comfortable working with diverse, multinational teams.'
    const cv = attached ? 'My CV is attached for your review.' : `My CV is available here for your review:\n${file.url}`
    const ask = pickFor(name + 'ask', [
      'I would welcome the opportunity to discuss how I can support your team, at a time convenient for you.',
      'I would be grateful for the opportunity of an interview, in person or online, at your convenience.',
    ])
    return {
      // city after the name, e.g. "| Kamran Zia Siddiquee, Muscat"
      subject: `Job Application${title ? `: ${title}` : ''}${who ? ` | ${who}${city ? `, ${city}` : ''}` : ''}`.slice(0, 190),
      body: [`${dear},`, opening, experience, delivery, fit, avail, `${cv} ${ask}`, 'Thank you for your time and consideration.', sign].filter(Boolean).join('\n\n'),
      short: `Good day. ${who ? `I am ${who}${aHead ? `, ${aHead}` : ''}, and ` : ''}I am applying for ${role} at ${name}. My CV is here:\n${file.url}\n\n${sign.replace('Best regards,\n', '')}`,
    }
  }

  // someone's own profile: their company, their place, only what they said they offer
  if (file.me) {
    const me = file.me
    const co = who || me.company
    const offer = (file.services || []).length ? file.services.map((x, i) => (i === 0 ? x : lowFirst(x))).join(', ') : (me.niche || file.niche || '')
    const intro = `We are ${co}, based in ${noDash(me.location)}.`
    const ask1 = pickFor(name + 'main', [
      `We would be glad to look at what ${name} needs and send you a clear quotation.`,
      `Tell us what ${name} needs and we will send you a clear quotation before any work starts.`,
    ])
    const sign = ['Best regards,', me.name, co !== me.name ? co : '', me.phone ? `Mobile: ${noDash(me.phone)}` : '', noDash(me.location)].filter(Boolean).join('\n')
    const p1 = `Good day! ${intro} ${offer ? `We offer ${lowFirst(noDash(offer))}. ` : ''}${ask1}`
    const p2 = `${attached ? 'Kindly find our company profile attached.' : `Kindly find our company profile here:\n${file.url}\n`} We would be happy to meet at a time that suits you.`
    return { subject: `${co} for ${name}`.slice(0, 90), body: [`${dear},`, p1, p2, sign].join('\n\n'), short: `${p1}\n\n${file.url}\n\n${sign}` }
  }

  // a real local address makes the email look genuine, not spam
  const place = 'Al Khuwair, Muscat, Oman'
  // the AI sometimes takes a slogan ("IT that runs.") as the company name: then use the name from the file name
  const fromFile = noDash(String(file.fileName || '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_]+/g, ' ')
    .replace(/\b(company profile|company portfolio|profile|portfolio|brochure|final|v\d+)\b/gi, ' ').replace(/\(\s*\d+\s*\)|\bcopy\b/gi, ' ').replace(/\s+/g, ' ').trim())
  const looksCo = (t) => /\b(LLC|L\.L\.C|SAOC|SAOG|SPC|Co\.?|Company|Trading|Est\.?|Establishment|Group|Enterprises|Tech|Technologies|Solutions|Services)\b/i.test(t)
  const coName = (who && looksCo(who) && !/\.$/.test(who)) ? who : (fromFile && looksCo(fromFile) ? fromFile : who.replace(/\.$/, ''))
  const bye = coName ? `Best regards,\n${coName}\n${place}` : `Best regards\n${place}`
  const us = coName ? `We are ${coName}, based in ${place}.` : `We are based in ${place}.`
  const shortCo = name.replace(/\b(L\.?L\.?C|S\.?A\.?O\.?C|S\.?A\.?O\.?G|SPC|W\.?L\.?L|Co\.?|Company)\b\.?/gi, '').replace(/[\s,]+$/, '').replace(/\s+/g, ' ').trim().slice(0, 45) || name
  // short on purpose: two paragraphs that read in a few seconds on a phone
  const main = pickFor(name + 'main', [
    `Whatever ${name} needs, we tailor it to your business and budget, at competitive prices with a clear quotation upfront. Our local team replies fast on call and WhatsApp and visits your site when needed.`,
    `We shape everything around ${name} and your budget, with competitive prices and a clear quotation before any work starts. You get a local team that answers quickly on call and WhatsApp and comes to your site when needed.`,
  ])
  // the services ticked on Find, e.g. "IT support and AMC, networking and Wi-Fi, CCTV and security"
  const svcList = (file.services || []).map((x, i) => (i === 0 ? x : lowFirst(x)))
  const svc = svcList.join(', ')
  const sw = softwareFor(`${rawName || ''}`, type)
  const p1 = `Good day! ${us ? us + ' ' : ''}${svc ? `We offer ${lowFirst(svc)}. ` : ''}For ${shortCo}, we also build ${sw.en}. ${main}`
  const p2 = attached
    ? 'Kindly find our company profile attached. Every good partnership starts with one short meeting, and we would be glad to visit you at a time that suits you.'
    : `Kindly find our company profile here:\n${file.url}\nEvery good partnership starts with one short meeting, and we would be glad to visit you at a time that suits you.`
  // Arabic name on the listing (likely Omani owned): formal Arabic (fusha) first, English below.
  // Fixed wording, no names inserted inside Arabic sentences, so the grammar stays correct.
  const arabic = HAS_ARABIC.test(String(rawName || ''))
  const arDear = contact === 'General manager' ? 'السيد المدير العام المحترم،' : contact === 'Administrator' ? 'السيد المسؤول الإداري المحترم،' : 'السادة الكرام،'
  const arBody = [arDear, 'تحية طيبة وبعد،',
    `نحن شركة KS TECH LLC، ومقرنا في الخوير، مسقط، سلطنة عُمان. ومن الحلول التي نقدمها لمؤسستكم: ${sw.ar}. نصمم جميع خدماتنا وفق احتياجات مؤسستكم وميزانيتها، وبأسعار تنافسية مع عرض سعر واضح قبل بدء أي عمل. ويتواصل معكم فريقنا المحلي بسرعة عبر الهاتف وواتساب، ويزوركم في موقعكم عند الحاجة.`,
    attached ? 'تجدون مرفقًا الملف التعريفي لشركتنا. وكل شراكة ناجحة تبدأ بلقاء قصير، ويسعدنا زيارتكم في الوقت الذي يناسبكم.' : `تجدون الملف التعريفي لشركتنا على الرابط التالي:\n${file.url}\nوكل شراكة ناجحة تبدأ بلقاء قصير، ويسعدنا زيارتكم في الوقت الذي يناسبكم.`,
    'مع خالص التحية والتقدير،\nKS TECH LLC\nالخوير، مسقط، سلطنة عُمان'].join('\n\n')
  const enBody = [`${dear},`, p1, p2, bye].join('\n\n')
  return {
    // short, local subject that makes them want to open it; Arabic-named businesses get an Arabic-only subject
    subject: (arabic
      ? 'فريق KS TECH LLC في خدمة مؤسستكم، هنا في مسقط'
      : `KS TECH LLC team for ${shortCo}, right here in Muscat`).slice(0, 90),
    body: arabic ? `${arBody}\n\n* * *\n\n${enBody}` : enBody,
    short: `Good day! ${us ? us + ' ' : ''}Whatever you need will be tailored to your business and budget. Competitive prices and a clear quotation upfront.\n\nKindly find our company profile here:\n${file.url}${coName ? `\n\n${coName}` : ''}`,
  }
}

function audienceMessage({ sender, audienceFor, name, offer, me = null }) {
  if (me) return ownMessage({ me, name, offer })
  const what = { 'travel agencies': 'travel agency', 'rent a car': 'car rental company', 'training institutes': 'training institute',
    'manpower and recruitment': 'manpower and recruitment company', 'pest control': 'pest control company',
    'office furniture': 'office furniture company', 'corporate catering': 'catering company', 'IT and CCTV': 'IT and CCTV company',
    'printing and signage': 'printing and signage company', 'facility management and cleaning': 'facility management company' }[audienceFor] || 'company'
  return `Good day. We are ${sender}, a Muscat-based ${what}. Many companies like ${name} work with us for ${String(offer || '').replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase()).replace(/\.$/, '')}. We offer corporate rates and one point of contact for your team.\nCould we send you our company profile and rates?`
}

// first message from someone's own profile
function ownMessage({ me, name, offer }) {
  const what = String(offer || me.niche || '').replace(/\.$/, '')
  return `Good day. I am ${me.name}${me.company !== me.name ? ` from ${me.company}` : ''}, based in ${me.location}.${what ? ` We work in ${lowFirst(what)}` : ' We'}${what ? ' and' : ''} would be glad to help ${name}.\nCould we send you our company profile and rates?\n\nBest regards,\n${me.name}${me.phone ? `\n${me.phone}` : ''}`
}

function templateMessage({ service, name, type, area, hasWebsite, ref, lang }) {
  const link = `https://kstech-solutions.vercel.app/?ref=${ref}#work`
  const where = area ? ` in ${area}` : ''
  if (lang === 'ur') {
    const line = service === 'quotes'
      ? 'بہت سے کاروبار ان گاہکوں کو کھو دیتے ہیں جو قیمت پوچھ کر خاموش ہو جاتے ہیں۔ ہمارا ایجنٹ ہر قیمت کا فالو اپ کرتا ہے، اور آپ صرف سنجیدہ گاہکوں سے بات کرتے ہیں۔'
      : service === 'booking'
        ? 'جو لوگ اپائنٹمنٹ کے بارے میں پوچھتے ہیں مگر بک نہیں کرتے، ہمارا ایجنٹ ہر ایک کو دو خالی وقت بھیجتا ہے تاکہ کوئی گاہک ضائع نہ ہو۔'
        : 'آپ کے مینو یا سروسز اور واٹس ایپ آرڈر کے ساتھ ایک سادہ ویب سائٹ سے نئے گاہک آپ تک آسانی سے پہنچ سکیں گے۔'
    return `السلام علیکم۔ میں کامران ضیاء صدیقی ہوں، KS TECH LLC کا مالک، جو مسقط کی ایک آئی ٹی کمپنی ہے۔ ${line}\n${link}\nکیا میں آپ کو کچھ نمونے دکھا سکتا ہوں؟`
  }
  const intro = `Good day. I'm Kamran Zia Siddiquee, owner of KS TECH LLC, a Muscat-based IT company. I came across ${name}${where}.`
  const body = service === 'quotes'
    ? `Many businesses lose customers who ask for a price and then go quiet. Our agent follows up every quote for you, so you only talk to the serious buyers.`
    : service === 'booking'
      ? `When people message to ask about an appointment, some never book. Our booking agent answers every enquiry with two free times, so fewer customers slip away.`
      : hasWebsite
        ? `We help businesses like yours get more customers online, with online booking, WhatsApp ordering and follow-ups.`
        : `I noticed ${name} has no website listed online, so people searching for a ${type.toLowerCase()} nearby may not find you. We build simple websites with WhatsApp ordering and booking.`
  return `${intro} ${body}\n${link}\nCan I show you a few examples?`
}

// Businesses already searched for a company (shown before, checked, or saved as leads), so searches bring fresh ones
const nameKey = (n) => String(n || '').toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]/g, '').slice(0, 120)
export async function getSeen({ clientId }) {
  const supabase = createClient()
  const [a, b] = await Promise.all([
    supabase.from('seen_businesses').select('name_key, email').eq('client_id', clientId).limit(5000),
    supabase.from('leads').select('business_name, email').eq('client_id', clientId).limit(5000),
  ])
  // emails already used (resume or portfolio), so the same company never comes back under another name
  const mail = (e) => String(e || '').trim().toLowerCase()
  const emails = [...new Set([...(a.data || []), ...(b.data || [])].map((r) => mail(r.email)).filter((e) => e.includes('@')))]
  return { keys: [...new Set([...(a.data || []).map((r) => r.name_key), ...(b.data || []).map((r) => nameKey(r.business_name))])], emails }
}
export async function markSeen({ clientId, items }) {
  const supabase = createClient()
  const rows = (Array.isArray(items) ? items : []).slice(0, 500)
    .map((b) => ({ client_id: clientId, name_key: nameKey(b.name), name: clean(b.name, 120), email: clean(b.email, 120) }))
    .filter((r) => r.name_key)
  if (!rows.length) return { ok: true }
  const { error } = await supabase.from('seen_businesses').upsert(rows, { onConflict: 'client_id,name_key', ignoreDuplicates: true })
  return error ? { error: 'Could not remember these businesses.' } : { ok: true }
}
export async function forgetSeen({ clientId }) {
  const supabase = createClient()
  const { error, count } = await supabase.from('seen_businesses').delete({ count: 'exact' }).eq('client_id', clientId)
  return error ? { error: 'Only admins can do this.' } : { ok: true, count }
}

// Admin: delete all leads of one service for a real (not demo) client; messages and follow-ups go with them
export async function clearLeads({ clientId, service }) {
  const supabase = createClient()
  const { data: c } = await supabase.from('clients').select('id, is_demo').eq('id', clientId).single()
  if (!c) return { error: 'Company not found.' }
  if (c.is_demo) return { error: 'Use Restart demo for demo companies.' }
  let q = supabase.from('leads').delete({ count: 'exact' }).eq('client_id', clientId)
  if (['leadgen', 'quotes', 'booking'].includes(service)) q = q.eq('service', service)
  const { error, count } = await q
  if (error) return { error: 'Only admins can clear leads.' }
  await supabase.from('agent_events').insert({ client_id: clientId, kind: 'clear', message: `${count ?? 'All'} leads cleared` })
  revalidatePath('/dashboard')
  return { ok: true, count }
}

// Admin: save businesses from the live search as leads, optionally with ready-made drafts
export async function addFoundLeads({ clientId, service, items, withDrafts, searchedNear, runId, searchLabel, attachment, country }) {
  const supabase = createClient()
  const me = await senderOf(supabase, clientId)
  const file = cleanAttachment(attachment, me)
  const svc = ['leadgen', 'quotes', 'booking'].includes(service) ? service : 'leadgen'
  // only Oman businesses: skip any listing whose number is not +968
  const omanOk = (ph) => { const d = String(ph || '').split(/[;,/|]/)[0].replace(/[^\d+]/g, ''); return !d || (d.startsWith('+') ? d.startsWith('+968') : d.startsWith('00') ? d.startsWith('00968') : (d.startsWith('968') || d.length <= 8)) }
  // searching another country: its own phone numbers are fine (the Oman-only check would drop every listing)
  const cc = /^[A-Z]{2}$/.test(String(country || '')) ? country : 'OM'
  const phoneOk = (ph) => cc === 'OM' ? omanOk(ph) : phoneInCountry(ph, cc)
  const list = (Array.isArray(items) ? items.slice(0, 300) : []).filter((b) => phoneOk(b?.phone) && phoneOk(b?.whatsapp) && (me || !NEVER_LEAD.test(`${b?.name || ''} ${b?.website || ''} ${b?.email || ''}`)))
  let added = 0, drafts = 0, dup = 0, blocked = 0, noFile = 0
  const { data: client } = await supabase.from('clients').select('name, slug').eq('id', clientId).single()
  // KS Tech's own account searching for another company: leave the sender for you to fill in before approving
  const sender = !client || client.slug === 'kstech' ? 'KS TECH LLC' : client.name
  // another candidate's CV went to this company in the last 7 days: no email for this one
  const taken = { emails: new Set(), names: new Set() }
  if (file?.candidateId) {
    const since = new Date(Date.now() - CANDIDATE_GAP_DAYS * 86400000).toISOString()
    const { data: recent } = await supabase.from('outreach').select('candidate_id, leads(email, business_name)')
      .not('candidate_id', 'is', null).neq('candidate_id', file.candidateId).neq('status', 'rejected').gte('created_at', since).limit(3000)
    for (const r of recent || []) {
      if (r.leads?.email) taken.emails.add(r.leads.email.toLowerCase())
      if (r.leads?.business_name) taken.names.add(r.leads.business_name.toLowerCase().trim())
    }
  }
  let gap = 0
  for (const b of list) {
    const name = clean(b.name, 120)
    if (!name) continue
    const gaps = Array.isArray(b.gaps) ? b.gaps.slice(0, 3) : []
    const row = {
      client_id: clientId,
      service: svc,
      business_name: name,
      category: clean(b.typeKey || b.type, 60)?.toLowerCase().replace(/\s+/g, '_') || null,
      area: clean(b.area, 60) || clean(searchedNear, 60),
      phone: clean(b.phone, 30),
      email: clean(b.email, 120)?.toLowerCase() || null,
      website: clean(b.website, 200),
      google_maps_url: clean(b.mapUrl, 400),
      source: clean(b.source, 30) || 'openstreetmap',
      problem_found: gaps[0] || null,
      problem_evidence: gaps.length ? `Public map listing: ${gaps.join(', ').toLowerCase()}` : null,
      suggested_service: b.audienceFor ? clean(b.offer, 160) : me ? clean(me.niche, 160) : svc === 'quotes' ? 'Quote follow-up agent' : svc === 'booking' ? 'Booking agent' : (b.website ? 'Online booking and WhatsApp ordering' : 'Website with WhatsApp ordering'),
      why_chosen: (b.size?.label ? `${clean(b.size.label, 10)} company (estimated ${clean(b.size.staff, 20)}). ` : '') + (b.audienceFor ? `${b.type || 'Business'}, a likely ${b.audienceFor === 'your resume' ? 'employer' : 'buyer'} for ${clean(b.audienceFor, 60)}: ${clean(b.offer, 160)}. ${b.km == null ? 'Listed on Yellow Pages Oman.' : `About ${Number(b.km).toFixed(1)} km from ${searchedNear || 'the search area'}.`}` : `${b.type || 'Business'} ${b.km == null ? 'listed on Yellow Pages Oman' : `about ${Number(b.km).toFixed(1)} km from ${searchedNear || 'the search area'}`}.${gaps.length ? ' ' + gaps.join('. ') + '.' : ''}`),
      score: Number.isFinite(Number(b.score)) ? Math.max(1, Math.min(10, Math.round(Number(b.score)))) : null,
      status: 'new',
      search_run_id: runId || null,
      email_source: b.email ? clean([b.contact ? `${b.contact} email` : null, b.emailHow, b.emailFrom].filter(Boolean).join(': '), 300) : null,
      search_label: clean(searchLabel, 160),
    }
    const { data: lead, error } = await supabase.from('leads').insert(row).select('id, ref_code, duplicate_of, do_not_contact').single()
    if (error || !lead) continue
    added++
    if (lead.duplicate_of) dup++
    if (!withDrafts) continue
    if (lead.do_not_contact) { blocked++; continue }
    // email first when one was found, otherwise WhatsApp
    // email only: a business without an email never gets a message (no WhatsApp drafts)
    const channel = row.email ? 'email' : null
    if (!channel) { noFile++; continue }
    if (file && file.candidateId && (taken.emails.has(String(row.email || '').toLowerCase()) || taken.names.has(name.toLowerCase().trim()))) { gap++; continue }
    if (file) {
      // Resume or company portfolio: one email (or WhatsApp if no email) with the file link
      const msg = fileMessage({ file, name, contact: b.contact, type: b.target || b.type, why: b.offer })
      const row = {
        lead_id: lead.id, client_id: clientId, channel, language: 'en',
        subject: channel === 'email' ? msg.subject : null,
        message_draft: channel === 'email' ? msg.body : msg.short, // WhatsApp cannot attach, so it keeps the link
        status: 'draft',
      }
      // the file goes with the email as a real attachment (needs the attachment columns, see supabase/2026-12-02_attachments.sql)
      let { error: fErr } = await supabase.from('outreach').insert(channel === 'email'
        ? { ...row, attachment_url: file.url, attachment_name: file.fileName, sender_name: file.person || null, file_kind: file.kind, candidate_id: file.candidateId || null }
        : { ...row, candidate_id: file.candidateId || null })
      if (fErr && channel === 'email') {
        // attachment columns not added: save the file details next to the file in storage instead
        const { data: o2, error: e2 } = await supabase.from('outreach').insert(row).select('id').single()
        fErr = e2
        if (o2) {
          const meta = JSON.stringify({ attachment_url: file.url, attachment_name: file.fileName, sender_name: file.person || null, file_kind: file.kind })
          const { error: upErr } = await supabase.storage.from('portfolios')
            // the bucket only accepts document and photo types, so this small JSON note is stored with a PDF type
            .upload(`${clientId}/outreach/${o2.id}.json`, new Blob([meta], { type: 'application/pdf' }), { upsert: true, contentType: 'application/pdf' })
          if (upErr) {
            // could not save the details either: keep the download link in the email
            const alt = fileMessage({ file, name, contact: b.contact, type: b.target || b.type, why: b.offer, attached: false })
            await supabase.from('outreach').update({ message_draft: alt.body }).eq('id', o2.id)
          }
        }
      }
      if (!fErr) drafts++
      continue
    }
    // Resume / portfolio search: only an email with the file attached. Never a sales message,
    // and never WhatsApp (it cannot carry the file). The lead stays saved for a visit or a call.
    if (/^your (resume|portfolio)$/.test(String(b.audienceFor || ''))) { noFile++; continue }
    const langs = b.audienceFor || me ? ['en'] : /pakistan|lahori|karachi|kolachi|peshawari|multani/i.test(`${name} ${b.cuisine || ''}`) ? ['en', 'ur'] : ['en']
    for (const lang of langs) {
      const { error: dErr } = await supabase.from('outreach').insert({
        lead_id: lead.id,
        client_id: clientId,
        channel,
        language: lang,
        subject: channel === 'email' ? (b.audienceFor ? `Corporate rates for ${name}` : `Quick idea for ${name}`) : null,
        message_draft: b.audienceFor ? audienceMessage({ sender, audienceFor: b.audienceFor, name, offer: me ? null : b.offer, me }) : me ? ownMessage({ me, name }) : templateMessage({ service: svc, name, type: b.type || 'business', area: row.area, hasWebsite: Boolean(b.website), ref: lead.ref_code, lang }),
        status: 'draft',
      })
      if (!dErr) drafts++
    }
  }
  if (added) {
    await supabase.from('agent_events').insert({
      client_id: clientId, kind: 'find',
      message: `${added} lead${added === 1 ? '' : 's'} saved from live search${drafts ? `, ${drafts} draft${drafts === 1 ? '' : 's'} written` : ''}`,
    })
  }
  revalidatePath('/dashboard')
  return { ok: true, added, drafts, dup, blocked, gap, noFile }
}

// Admin: write a message draft for a lead (goes to the client for approval)
export async function addDraft(input) {
  const supabase = createClient()
  const message = clean(input.message, 4000)
  if (!message) return { error: 'Write the message first.' }
  const channel = ['email', 'whatsapp'].includes(input.channel) ? input.channel : 'email'
  const language = ['en', 'ar', 'ur'].includes(input.language) ? input.language : 'en'
  const { data: lead } = await supabase.from('leads').select('id, client_id, business_name, do_not_contact').eq('id', input.leadId).single()
  if (!lead) return { error: 'Lead not found.' }
  if (lead.do_not_contact) return { error: 'This business is on the do-not-contact list.' }
  const { error } = await supabase.from('outreach').insert({
    lead_id: lead.id,
    client_id: lead.client_id,
    channel,
    language,
    subject: channel === 'email' ? clean(input.subject, 200) : null,
    message_draft: message,
    status: 'draft',
  })
  if (error) return { error: 'Could not save the draft. Only admins can write drafts.' }
  await supabase.from('agent_events').insert({ client_id: lead.client_id, kind: 'draft', message: `Message drafted for ${lead.business_name}` })
  revalidatePath('/dashboard')
  return { ok: true }
}

// Client or admin: record the result of a lead (replied, meeting, won, lost)
export async function setResult({ id, status, note }) {
  const supabase = createClient()
  const { data, error } = await supabase.rpc('client_set_result', { p_lead: id, p_status: status, p_note: clean(note, 300) })
  if (error || data !== 'ok') {
    return { error: data === 'forbidden' ? 'You can only update your own leads.' : 'Could not save. Refresh and try again.' }
  }
  revalidatePath('/dashboard')
  return { ok: true }
}

// ---------- My profile: people who made their own profile on the login page ----------

export async function saveMyProfile({ name, phone, location, company, niche }) {
  const supabase = createClient()
  const { data, error } = await supabase.rpc('save_my_profile', { p_name: name || '', p_phone: phone || '', p_location: location || '', p_company: company || '', p_niche: niche || '' })
  if (error || data !== 'ok') return { error: data === 'no_name' ? 'Enter your name.' : 'Could not save your profile. Try again.' }
  revalidatePath('/dashboard')
  return { ok: true }
}

// Deletes this person's files, leads, emails, mailbox, company and login. Nobody else's data is touched.
export async function deleteMyProfile({ confirm }) {
  if (confirm !== 'DELETE') return { error: 'Type DELETE to confirm.' }
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Sign in first.' }
  const { data: prof } = await supabase.from('profiles').select('client_id, role').eq('user_id', user.id).single()
  if (prof?.role === 'admin' || !prof?.client_id || !(await canManage(supabase))) return { error: 'Only your own profile can be deleted here.' }
  const box = supabase.storage.from('portfolios')
  for (const dir of [`${prof.client_id}/outreach`, prof.client_id]) {
    for (let i = 0; i < 20; i++) {
      const { data: list, error } = await box.list(dir, { limit: 100 })
      if (error) return { error: 'Could not delete your files. Nothing else was deleted, try again.' }
      const paths = (list || []).filter((f) => f.id).map((f) => `${dir}/${f.name}`)
      if (!paths.length) break
      const { data: gone, error: rmErr } = await box.remove(paths)
      if (rmErr || !gone?.length) return { error: 'Could not delete your files. Your profile is still here, try again.' }
    }
  }
  const { data, error } = await supabase.rpc('delete_my_profile')
  if (error || data !== 'ok') return { error: 'Your files were deleted but the profile was not. Try again.' }
  await supabase.auth.signOut().catch(() => {})
  redirect('/login')
}

export async function signOut() {
  const supabase = createClient()
  await supabase.auth.signOut()
  redirect('/login')
}


// Mailbox check before a candidate's email goes out (Hunter, needs HUNTER_API_KEY in Vercel).
// 'bad' = the mailbox does not exist. Anything else (or no key, or no credits) = send.
async function verifyMailbox(email) {
  const key = process.env.HUNTER_API_KEY
  if (!key || !email) return 'unknown'
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), 12000)
  try {
    const res = await fetch(`https://api.hunter.io/v2/email-verifier?email=${encodeURIComponent(email)}&api_key=${encodeURIComponent(key)}`, { cache: 'no-store', signal: ctrl.signal })
    if (!res.ok) return 'unknown'
    const d = (await res.json())?.data || {}
    return d.status === 'invalid' || d.result === 'undeliverable' ? 'bad' : 'ok'
  } catch { return 'unknown' } finally { clearTimeout(t) }
}

// ---------- Candidates: people whose CVs go out from their own Gmail ----------

export async function listCandidates() {
  const supabase = createClient()
  if (!(await isAdminUser(supabase))) return { candidates: [] }
  const { data, error } = await supabase.from('candidates').select('id, name, job_title, cv_url, cv_name, cv_path, analysis, email, followups, created_at').order('created_at')
  if (error) return { candidates: [], error: /relation|does not exist/i.test(error.message) ? 'Run the candidates SQL in Supabase first.' : 'Could not load candidates.' }
  const ids = (data || []).map((c) => c.id)
  const sentBy = {}
  if (ids.length) {
    const { data: rows } = await supabase.from('outreach').select('candidate_id, status, sent_at, leads(business_name, email)')
      .in('candidate_id', ids).in('status', ['sent', 'replied', 'no_reply']).order('sent_at', { ascending: false }).limit(3000)
    for (const r of rows || []) (sentBy[r.candidate_id] ||= []).push({ name: r.leads?.business_name, email: r.leads?.email, at: r.sent_at, status: r.status })
  }
  return { candidates: (data || []).map((c) => ({ ...c, sent: sentBy[c.id] || [] })) }
}

// Add a candidate: his Gmail and app password are tested first, then saved (password encrypted)
export async function addCandidate({ name, jobTitle, email, password, cv }) {
  const supabase = createClient()
  if (!(await isAdminUser(supabase))) return { error: 'Only admins can add candidates.' }
  const { canStore, encrypt, makeTransport, PROVIDERS } = await import('@/lib/mailAccounts')
  if (!canStore()) return { error: 'Add MAIL_SECRET in Vercel first, then redeploy.' }
  const nm = clean(name, 80)
  const addr = clean(email, 120)?.toLowerCase()
  const pass = String(password || '').replace(/\s+/g, '')
  if (!nm) return { error: 'Enter the candidate name.' }
  if (!addr || !/^[^@\s]+@gmail\.com$/i.test(addr)) return { error: 'Enter his Gmail address (name@gmail.com).' }
  if (!pass) return { error: 'Enter his Gmail app password.' }
  const base = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/portfolios/`
  if (!cv?.url || !String(cv.url).startsWith(base)) return { error: 'Upload his CV first.' }
  const smtp = PROVIDERS.gmail || { host: 'smtp.gmail.com', port: 465 }
  try {
    const t = await makeTransport({ host: smtp.host, port: smtp.port, user: addr, pass })
    await t.verify()
  } catch (e) {
    return { error: `Could not sign in to ${addr}: ${String(e?.message || e).slice(0, 120)}. Check the app password.` }
  }
  const { data: existing } = await supabase.from('mail_accounts').select('id, purpose').eq('email', addr).maybeSingle()
  if (existing && existing.purpose !== 'candidate') return { error: `${addr} is already one of your own sending accounts.` }
  const { data: acc, error: aErr } = await supabase.from('mail_accounts').upsert({
    email: addr, display_name: nm, provider: 'gmail', smtp_host: smtp.host, smtp_port: smtp.port, secret: encrypt(pass), purpose: 'candidate',
  }, { onConflict: 'email' }).select('id').single()
  if (aErr || !acc) return { error: 'Could not save his Gmail.' }
  const { data: c, error } = await supabase.from('candidates').insert({
    name: nm, job_title: clean(jobTitle, 80), email: addr, mail_account_id: acc.id,
    cv_url: cv.url, cv_name: clean(cv.name, 120), cv_path: clean(cv.path, 300),
  }).select('id').single()
  if (error) return { error: /relation|does not exist/i.test(error.message) ? 'Run the candidates SQL in Supabase first.' : 'Could not save the candidate.' }
  return { ok: true, id: c.id }
}

export async function updateCandidate({ id, followups, analysis, jobTitle, cv, name }) {
  const supabase = createClient()
  if (!(await isAdminUser(supabase))) return { error: 'Only admins can change candidates.' }
  const up = {}
  if (typeof followups === 'boolean') up.followups = followups
  if (analysis && typeof analysis === 'object') up.analysis = analysis
  if (jobTitle !== undefined) up.job_title = clean(jobTitle, 80)
  if (name !== undefined && clean(name, 80)) up.name = clean(name, 80)
  if (cv?.url) {
    const base = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/portfolios/`
    if (!String(cv.url).startsWith(base)) return { error: 'Upload the CV here.' }
    Object.assign(up, { cv_url: cv.url, cv_name: clean(cv.name, 120), cv_path: clean(cv.path, 300), analysis: null })
  }
  const { error } = await supabase.from('candidates').update(up).eq('id', id)
  if (error) return { error: 'Could not save.' }
  // follow-ups switched off: planned ones for this candidate are cancelled
  if (followups === false) {
    const { data: os } = await supabase.from('outreach').select('id').eq('candidate_id', id).limit(3000)
    const ids = (os || []).map((o) => o.id)
    if (ids.length) await supabase.from('followups').update({ done: true }).in('outreach_id', ids).eq('done', false)
  }
  return { ok: true }
}

// Remove a candidate and his saved Gmail password. Emails already sent stay in Reports.
export async function removeCandidate({ id }) {
  const supabase = createClient()
  if (!(await isAdminUser(supabase))) return { error: 'Only admins can remove candidates.' }
  const { data: c } = await supabase.from('candidates').select('mail_account_id').eq('id', id).single()
  const { data: os } = await supabase.from('outreach').select('id').eq('candidate_id', id).in('status', ['draft', 'approved']).limit(3000)
  if (os?.length) await supabase.from('outreach').update({ status: 'rejected' }).in('id', os.map((o) => o.id))
  const { error } = await supabase.from('candidates').delete().eq('id', id)
  if (error) return { error: 'Could not remove.' }
  if (c?.mail_account_id) await supabase.from('mail_accounts').delete().eq('id', c.mail_account_id).eq('purpose', 'candidate')
  revalidatePath('/dashboard')
  return { ok: true }
}
