// หน้าที่: ตอบ 404 เมื่อเรียก /api/ ที่ไม่มีอยู่
export function onRequest() {
  return Response.json(
    { success: false, error: 'API endpoint not found', code: 'NOT_FOUND' },
    { status: 404, headers: { 'Cache-Control': 'no-store' } }
  );
}
