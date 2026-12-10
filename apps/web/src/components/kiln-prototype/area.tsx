import type { Api, SessionUser } from '../../lib/types';
import type { QcTabName } from '../../lib/workspace-tabs';
import KilnPanel, { type KilnTab } from '../kiln/panel';
import QcDocumentsPage from '../qc-documents/page';
import KilnPrototype from './panel';

export default function KilnArea({
  api,
  user,
  qc = false,
  qa = false,
  initialKilnTab,
  initialQcTab,
  onKilnTabChange,
  onQcTabChange,
  openQc,
  openFiringPlanner,
}: {
  api: Api;
  user: SessionUser;
  qc?: boolean;
  qa?: boolean;
  initialRoundId?: number;
  initialKilnTab?: KilnTab;
  initialQcTab?: QcTabName;
  onKilnTabChange?: (tab: KilnTab) => void;
  onQcTabChange?: (tab: QcTabName) => void;
  openQc: (id: number) => void;
  openStock: () => void;
  openFiringPlanner?: () => void;
}) {
  if (qa) {
    return <KilnPrototype api={api} user={user} qa={true} initialTab={qc ? 'QC' : 'ภาพรวม'} />;
  }
  if (qc) {
    return (
      <QcDocumentsPage
        api={api}
        user={user}
        initialTab={initialQcTab}
        onTabChange={onQcTabChange}
        openFiringPlanner={openFiringPlanner}
      />
    );
  }
  return (
    <KilnPanel
      api={api}
      user={user}
      initialTab={initialKilnTab ?? 'ภาพรวม'}
      onTabChange={onKilnTabChange}
      openQc={openQc}
    />
  );
}
