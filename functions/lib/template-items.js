// หน้าที่: ตรวจว่ารายการที่ส่งมาจัดอันดับเป็นของหัวข้อนั้นจริง
// ค่าเฉลี่ยชุมชนแสดงชื่อรายการตามที่ส่งมา ถ้าไม่ตรวจ ใครก็ใส่ข้อความอื่นลงหัวข้อของคนอื่นได้
export async function hasForeignItem(db, templateId, items) {
  const { results } = await db.prepare('SELECT item_id FROM template_items WHERE template_id = ?').bind(templateId).all();
  const known = new Set(results.map(row => String(row.item_id).trim()));
  return items.some(item => !known.has(item.item_id));
}
