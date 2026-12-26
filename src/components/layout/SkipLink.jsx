// หน้าที่: ลิงก์ข้ามไปเนื้อหาสำหรับผู้ใช้คีย์บอร์ด
import { useTranslation } from 'react-i18next';

export default function SkipLink() {
  const { t } = useTranslation();
  return <a href="#main-content" className="skip-link">{t('common.skipToContent')}</a>;
}
