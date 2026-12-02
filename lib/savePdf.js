// Save a jsPDF document.
// On phones: open the share menu (Save to Files, Drive, WhatsApp...) so the user stays on the dashboard.
// Android Chrome otherwise opens the PDF in a new tab, and Back can't return to Reports.
// On computers (or if sharing is not possible): normal download.
export async function savePdf(doc, name) {
  const phone = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '')
  if (phone && navigator.canShare) {
    try {
      const file = new File([doc.output('blob')], name, { type: 'application/pdf' })
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: name })
        return
      }
    } catch (e) {
      if (e?.name === 'AbortError') return // user closed the share menu
    }
  }
  doc.save(name)
}
