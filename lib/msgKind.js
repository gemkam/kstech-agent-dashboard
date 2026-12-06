// Resume emails (job applications) vs company emails (portfolio, offers, normal leads)
export function isResumeMsg(o) {
  return o.file_kind === 'resume' || (!o.file_kind && /please find my cv|my full cv|apply for any suitable position|application to |job application|my application for/i.test(`${o.subject || ''} ${o.message_draft || ''}`))
}
export const kindLabel = (o) => (isResumeMsg(o) ? 'Resume' : 'Portfolio')
