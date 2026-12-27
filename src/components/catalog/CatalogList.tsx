import { useEffect, useRef, type MouseEvent } from "react";
import type { PlaceFeature } from "../../domain/places";
import { resolvePublicPath } from "../../services/publicPath";
import { CatalogListContent, type CatalogListContentProps } from "./CatalogListContent";

type CatalogListProps = Omit<CatalogListContentProps, "onSelect" | "getImageSrc" | "scrollContainer" | "headingId"> & {
  onSelect: (place: PlaceFeature) => void;
};

export function CatalogList({ onSelect, ...props }: CatalogListProps) {
  const scrollContainer = useRef<HTMLElement>(null);
  const selection = useRef<{ link: HTMLAnchorElement; scrollTop: number } | null>(null);

  useEffect(() => {
    if (!props.detailsOpen && selection.current) {
      const { link, scrollTop } = selection.current;
      if (scrollContainer.current) scrollContainer.current.scrollTop = scrollTop;
      link.focus({ preventScroll: true });
      selection.current = null;
    }
  }, [props.detailsOpen]);

  function handleSelect(event: MouseEvent<HTMLAnchorElement>, place: PlaceFeature) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    selection.current = { link: event.currentTarget, scrollTop: scrollContainer.current?.scrollTop ?? 0 };
    onSelect(place);
  }

  return <CatalogListContent {...props} scrollContainer={scrollContainer} onSelect={handleSelect} getImageSrc={resolvePublicPath} />;
}
