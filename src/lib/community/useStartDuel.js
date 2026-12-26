// หน้าที่: กดเทียบความชอบ ใช้อันดับเดิมถ้าเคยจัดแล้ว ไม่งั้นพาไปจัดก่อน
import { useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useUser } from '../../context/UserContext';
import { useToast } from '../../components/ui/Toast';
import { loginPath } from '../utils/navigation';
import { submitDuel } from '../api';

export const duelRankPath = (templateId, opponentRankingId) =>
  `/rank?template=${encodeURIComponent(templateId)}&mode=duel${opponentRankingId ? `&with=${encodeURIComponent(opponentRankingId)}` : ''}`;

/** opponentRankingId = โพสต์ของคนที่จะเทียบด้วย; ไม่ส่ง = เทียบกับเจ้าของหัวข้อ */
export default function useStartDuel({ templateId, opponentRankingId, onRankingRequired }) {
  const navigate = useNavigate();
  const { currentUser } = useUser();
  const toast = useToast();
  const { t } = useTranslation();
  const pending = useRef(false);

  return async () => {
    const rankPath = duelRankPath(templateId, opponentRankingId);
    if (!currentUser) {
      toast.warning(t('duel.warnLoginDuel'));
      navigate(loginPath(rankPath));
      return;
    }
    if (pending.current) return;
    pending.current = true;
    const result = await submitDuel({ template_id: templateId, opponent_ranking_id: opponentRankingId });
    pending.current = false;
    if (result.success) navigate(`/duel/${encodeURIComponent(result.data.id)}`);
    else if (result.code !== 'RANKING_REQUIRED') toast.error(result.error || t('common.error'));
    else if (onRankingRequired) onRankingRequired();
    else navigate(rankPath);
  };
}
