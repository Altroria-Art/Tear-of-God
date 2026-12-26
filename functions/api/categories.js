// หน้าที่: ชื่อเดิมของ /api/hashtags เก็บไว้ให้ลิงก์เก่าใช้ได้
// Legacy endpoint now uses the hashtag catalog. New callers use /api/hashtags.
export { onRequestGet } from './hashtags.js';
