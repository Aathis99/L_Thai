"use client";

import { useState } from "react";
import { visibleCategoryTabs, type CategoryTab } from "../../lib/category";
import type { CatalogState } from "../../lib/tile-catalog";
import type { Api, SessionUser } from "../../lib/types";
import ColorChartPanel from "../color-chart/panel";
import Catalog from "../pressing/catalog";
import BoxTypesPanel, { loadBoxes } from "./boxes";
import Clays from './clays';
import type {ClayRegistryState} from '../../lib/clay-registry';
import { CategoryRecords, type CategoryRecordsProps } from "./records";
import TemperatureRanges, { loadRanges } from "./ranges";

async function loadTiles(api: Api) {
  return api<CatalogState>("/catalog/state");
}
async function loadClays(api:Api){return api<ClayRegistryState>('/catalog/clays');}

function TileCatalog({ data, api, user, onSaved, refresh, loading }: CategoryRecordsProps<CatalogState>) {
  return (
    <Catalog
      data={data}
      actions={{ api, onSaved, can: permission => user.permissions.includes(permission) }}
      refresh={refresh}
      loading={loading}
    />
  );
}

export default function CategoryPanel({
  api,
  user,
  activeTab,
  onTabChange,
}: {
  api: Api;
  user: SessionUser;
  activeTab?: CategoryTab;
  onTabChange?: (tab: CategoryTab) => void;
}) {
  const tabs = visibleCategoryTabs(user.permissions);
  const [selected, setSelected] = useState<CategoryTab>();
  const resolvedTab = activeTab ?? selected;
  const current = tabs.find(tab => tab.id === resolvedTab) ?? tabs[0];
  if (!current) return null;

  const selectTab = (tab: CategoryTab) => {
    setSelected(tab);
    onTabChange?.(tab);
  };

  return (
    <div className={current.id === "tiles" ? "pressing-panel catalog-viewport-panel" : "pressing-panel"}>
      <div className="pressing-navigation">
        <nav aria-label="เมนูหมวดหมู่">
          {tabs.map(tab => (
            <button key={tab.id} type="button" className={`button ${current.id === tab.id ? "tab-selected" : "secondary"}`}
              aria-pressed={current.id === tab.id} onClick={() => selectTab(tab.id)}>
              {tab.label}
            </button>
          ))}
        </nav>
      </div>
      {current.id === "tiles" &&
        <CategoryRecords key="tiles" api={api} user={user} load={loadTiles} Component={TileCatalog} hideRefreshBar />}
      {current.id === "color-chart" && <ColorChartPanel api={api} user={user} />}
      {current.id === "boxes" && <CategoryRecords key="boxes" api={api} user={user} load={loadBoxes} Component={BoxTypesPanel} />}
      {current.id === "clays" && <CategoryRecords key="clays" api={api} user={user} load={loadClays} Component={Clays}/>}
      {current.id === "ranges" &&
        <CategoryRecords key="ranges" api={api} user={user} load={loadRanges} Component={TemperatureRanges} />}
    </div>
  );
}
