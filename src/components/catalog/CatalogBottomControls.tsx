import type { ReactNode } from "react";
import type { CatalogView } from "../../domain/catalogList";

type CatalogBottomControlsProps = {
  view: CatalogView;
  viewLink: ReactNode;
  status?: ReactNode;
  notice?: ReactNode;
  isViewLinkHidden?: boolean;
};

export function CatalogBottomControls({ view, viewLink, status, notice, isViewLinkHidden = false }: CatalogBottomControlsProps) {
  return (
    <div
      className={`pointer-events-none z-3 grid shrink-0 items-end gap-2 px-4 pb-[max(16px,env(safe-area-inset-bottom))] max-[700px]:pr-[max(12px,env(safe-area-inset-right))] max-[700px]:pl-[max(12px,env(safe-area-inset-left))] min-[1040px]:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] ${view === "map" ? "fixed inset-x-0 bottom-0" : "relative"}`}
    >
      {status ? <div className="pointer-events-auto w-fit min-w-0 max-w-[min(420px,100%)] justify-self-start max-[700px]:max-w-[calc(100%-56px)] min-[1040px]:col-start-1 min-[1040px]:row-start-1">{status}</div> : null}
      <div className={`w-fit justify-self-center min-[1040px]:col-start-2 min-[1040px]:row-start-1 ${isViewLinkHidden ? "invisible" : "pointer-events-auto"}`}>
        {viewLink}
      </div>
      {notice ? <div className="pointer-events-auto w-full empty:hidden max-[700px]:justify-self-center min-[701px]:mr-14 min-[701px]:w-[380px] min-[701px]:justify-self-end min-[1040px]:col-start-3 min-[1040px]:row-start-1">{notice}</div> : null}
    </div>
  );
}
