import type { Api, SessionUser } from '../../lib/types';
import KilnPanel, { type KilnTab } from '../kiln/panel';
import QcDocumentsPage from '../qc-documents/page';
import KilnPrototype from './panel';

export default function KilnArea({
  api,
  user,
  qc = false,
  qa = false,
  initialKilnTab,
  openQc,
  openFiringPlanner,
}: {
  api: Api;
  user: SessionUser;
  qc?: boolean;
  qa?: boolean;
  initialRoundId?: number;
  initialKilnTab?: KilnTab;
  openQc: (id: number) => void;
  openStock: () => void;
  openFiringPlanner?: () => void;
}) {
  if (qa) {
    return <KilnPrototype api={api} user={user} qa={true} initialTab={qc ? 'QC' : 'ภาพรวม'} />;
  }
  if (qc) {
    return <QcDocumentsPage api={api} user={user} openFiringPlanner={openFiringPlanner} />;
  }
  return <KilnPanel api={api} user={user} initialTab={initialKilnTab ?? 'ภาพรวม'} openQc={openQc} />;
}
