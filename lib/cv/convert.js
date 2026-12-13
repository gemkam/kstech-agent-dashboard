// Server only: rewrite an uploaded resume into the CV format the chosen country expects.
// Same engine as the CV Converter app: AI restructures the text (never invents facts),
// then an ATS-safe one-column PDF is drawn and saved next to the original upload.
import { readFileText } from '@/lib/fileAnalysis'
import { countryOf, cvFormatFor } from '@/lib/countries'
import { getFormat } from '@/lib/cv/formats'
import { structureCv } from '@/lib/cv/ai'
import { buildBlocks } from '@/lib/cv/layout'
import { renderPdf } from '@/lib/cv/render-pdf'

export async function convertResume({ url, country, folder, supabase, originalName = '' }) {
  const c = countryOf(country)
  const format = getFormat(cvFormatFor(c.code))
  const file = await readFileText(url)
  if (file.kind !== 'text' || file.text.replace(/\s/g, '').length < 80) {
    return { error: 'Could not read text from this resume (photos and scanned PDFs cannot be converted). Upload a Word or text PDF.' }
  }
  let cv
  try {
    cv = await structureCv(file.text, format)
  } catch (e) {
    return { error: String(e?.message || 'The AI could not rewrite this resume. Try again.').slice(0, 200) }
  }
  const pdf = await renderPdf(buildBlocks(cv, format), format, cv)
  // File name: keep the uploaded file's own name (always .pdf); if there is none, "Full Name Resume.pdf"
  const kept = String(originalName || '').replace(/\.[A-Za-z0-9]{2,5}$/, '').replace(/_/g, ' ').replace(/[^A-Za-z0-9 .'()-]+/g, ' ').replace(/\s+/g, ' ').trim()
  const person = (cv.name || '').replace(/[^A-Za-z0-9 .'-]+/g, ' ').replace(/\s+/g, ' ').trim()
  const name = kept ? `${kept}.pdf` : `${person ? person + ' ' : ''}Resume.pdf`
  const path = `${folder}/${Date.now()}-${name.replace(/[^A-Za-z0-9.-]+/g, '-')}`
  const { error } = await supabase.storage.from('portfolios').upload(path, Buffer.from(pdf), { contentType: 'application/pdf', upsert: false })
  if (error) return { error: `Could not save the converted resume: ${String(error.message).slice(0, 120)}` }
  const { data } = supabase.storage.from('portfolios').getPublicUrl(path)
  return { url: data.publicUrl, path, name, format: format.label, note: format.note, country: c.name, code: c.code,
    // what the converter read from the resume, so the email boxes fill by themselves
    person: cv.name || '', phone: cv.contact?.phone || '', location: cv.contact?.location || '', headline: cv.headline || '' }
}
