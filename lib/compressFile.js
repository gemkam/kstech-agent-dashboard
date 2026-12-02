// Browser only: shrink a file that is over the upload limit, before it is uploaded.
// PDF: each page is redrawn as a lighter picture and put back into a new PDF.
// Photo: made smaller and saved as JPG. Word files cannot be shrunk here.

const MB = 1024 * 1024

function canvasToBlob(canvas, quality) {
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/jpeg', quality))
}

async function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result)
    r.onerror = reject
    r.readAsDataURL(blob)
  })
}

// Tries lighter settings until the result fits. onProgress(text) shows where it is.
async function compressPdf(file, limitBytes, onProgress) {
  const { getDocumentProxy } = await import('unpdf')
  const { jsPDF } = await import('jspdf')
  const data = new Uint8Array(await file.arrayBuffer())
  const pdf = await getDocumentProxy(data)
  const n = pdf.numPages
  // dpi, jpeg quality
  const tries = [[110, 0.62], [90, 0.55], [72, 0.5], [60, 0.45], [50, 0.4]]
  for (let t = 0; t < tries.length; t++) {
    const [dpi, q] = tries[t]
    let doc = null
    let total = 0
    for (let i = 1; i <= n; i++) {
      onProgress?.(`Compressing... page ${i} of ${n}${t ? ' (smaller try)' : ''}`)
      const page = await pdf.getPage(i)
      const base = page.getViewport({ scale: 1 }) // in points (1/72 inch)
      const vp = page.getViewport({ scale: dpi / 72 })
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(vp.width)
      canvas.height = Math.ceil(vp.height)
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      await page.render({ canvasContext: ctx, viewport: vp }).promise
      const blob = await canvasToBlob(canvas, q)
      total += blob.size
      const w = base.width, h = base.height
      const orient = w > h ? 'l' : 'p'
      if (!doc) doc = new jsPDF({ orientation: orient, unit: 'pt', format: [w, h], compress: true })
      else doc.addPage([w, h], orient)
      doc.addImage(await blobToDataUrl(blob), 'JPEG', 0, 0, w, h, undefined, 'FAST')
      canvas.width = canvas.height = 0
      page.cleanup?.()
      // clearly too big already: stop and try lighter settings
      if (total > limitBytes * 1.05 && t < tries.length - 1) { doc = null; break }
    }
    if (!doc) continue
    const out = doc.output('blob')
    if (out.size <= limitBytes || t === tries.length - 1) {
      try { await pdf.destroy() } catch { /* ignore */ }
      if (out.size > limitBytes) throw new Error('This PDF is still too big after compressing. Try a shorter version.')
      return new File([out], file.name.replace(/\.pdf$/i, '') + '.pdf', { type: 'application/pdf' })
    }
  }
  throw new Error('Could not compress this PDF.')
}

async function compressImage(file, limitBytes, onProgress) {
  onProgress?.('Compressing photo...')
  const bmp = await createImageBitmap(file)
  for (const [maxSide, q] of [[2600, 0.8], [2000, 0.72], [1600, 0.65], [1200, 0.6]]) {
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bmp.width * scale)
    canvas.height = Math.round(bmp.height * scale)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height)
    const blob = await canvasToBlob(canvas, q)
    if (blob && blob.size <= limitBytes) {
      return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' })
    }
  }
  throw new Error('This photo is still too big after compressing.')
}

// Returns the file to upload: the same file when it already fits, otherwise a smaller copy
export async function shrinkToFit(file, limitMb, onProgress) {
  const limit = limitMb * MB * 0.95 // a little room under the limit
  if (file.size <= limitMb * MB) return file
  if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') return compressPdf(file, limit, onProgress)
  if (/\.(jpe?g|png|webp)$/i.test(file.name) || /^image\//.test(file.type)) return compressImage(file, limit, onProgress)
  throw new Error(`Word files over ${limitMb} MB cannot be compressed here. Save it as PDF and upload the PDF.`)
}

export function sizeMb(bytes) {
  return (bytes / MB).toFixed(1)
}
