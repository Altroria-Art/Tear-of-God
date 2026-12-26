// หน้าที่: สร้างลิงก์ล็อกอินที่พากลับหน้าเดิม
export function loginPath(next) {
  return `/login?next=${encodeURIComponent(next)}`;
}

export function signupPath(next) {
  return `/login?mode=signup&next=${encodeURIComponent(next)}`;
}

export function returnPath(search) {
  const next = new URLSearchParams(search).get('next');
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return '/';
  const url = new URL(next, window.location.origin);
  return url.origin === window.location.origin && url.pathname !== '/login' ? url.pathname + url.search + url.hash : '/';
}
