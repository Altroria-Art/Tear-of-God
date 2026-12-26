// หน้าที่: พรีวิวเวลาแชร์ลิงก์หน้าจัดอันดับ
import { serveAppWithMeta } from './lib/page-meta.js';

export async function onRequestGet(context) {
  return serveAppWithMeta(context);
}