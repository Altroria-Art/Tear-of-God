// หน้าที่: คัดลอกและสร้างลิงก์แชร์
export async function copyToClipboard(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function shareUrl(path) {
  return `${window.location.origin}${path}`;
}
