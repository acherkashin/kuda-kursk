import { ListIcon, MapIcon } from "lucide-react";
import { useHref, useLinkClickHandler, type To } from "react-router";
import type { CatalogView } from "../../domain/catalogList";
import { ButtonLink } from "../ui/ButtonLink";

type CatalogViewLinkProps = {
  view: CatalogView;
  to: To;
  onNavigate?: () => void;
};

export function CatalogViewLink({ view, to, onNavigate }: CatalogViewLinkProps) {
  const href = useHref(to);
  const handleLinkClick = useLinkClickHandler<HTMLAnchorElement>(to);
  const Icon = view === "list" ? ListIcon : MapIcon;

  return (
    <ButtonLink
      href={href}
      variant="primary"
      shape="pill"
      className="px-4 whitespace-nowrap shadow-[var(--shadow-panel)]"
      aria-label={view === "list" ? "Показать список" : "Показать карту"}
      onClick={(event) => {
        if (event.defaultPrevented) return;
        handleLinkClick(event);
        if (event.defaultPrevented) onNavigate?.();
      }}
    >
      <Icon aria-hidden="true" size={18} />
      {view === "list" ? "Список" : "Карта"}
    </ButtonLink>
  );
}
