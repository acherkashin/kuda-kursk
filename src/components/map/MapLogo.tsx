import type { ReactNode } from "react";
import { ArrowLeftIcon } from "lucide-react";
import { Link } from "react-router";
import { resolvePublicPath } from "../../services/publicPath";
import { IconButton } from "../ui/IconButton";

type MapLogoProps = {
  actionSlot?: ReactNode;
  className?: string;
  logoSrc: string;
  onBack?: (() => void) | undefined;
  subtitle?: string;
  title: string;
  variant?: "standalone" | "header";
};

export function MapLogo({ actionSlot, className, logoSrc, onBack, subtitle, title, variant = "standalone" }: MapLogoProps) {
  const accessibleName = subtitle ? `${title} — ${subtitle}` : title;
  const isHeader = variant === "header";
  const compactClass = isHeader
    ? "@max-[350px]:sr-only max-[390px]:sr-only min-[701px]:@max-[560px]:sr-only max-[701px]:w-13"
    : "";
  const content = (
    <>
      <img
        className="h-8 w-8 flex-none rounded-lg object-cover"
        src={resolvePublicPath(logoSrc)}
        alt={`Логотип «${title}»`}
        width="32"
        height="32"
      />
      <span className={`grid min-w-0 gap-0.5 overflow-hidden ${compactClass}`}>
        <span className={`truncate leading-none tracking-[-0.02em] ${isHeader ? "max-[701px]:text-[11px] max-[701px]:whitespace-normal" : ""}`}>
          {title}
        </span>
        {subtitle ? (
          <span className={`truncate whitespace-nowrap text-[12px] leading-none font-medium text-[var(--color-muted)] ${isHeader ? "max-[701px]:hidden" : ""}`}>
            {subtitle}
          </span>
        ) : null}
      </span>
    </>
  );

  if (isHeader) {
    return (
      <Link
        to="/maps/main"
        aria-label={accessibleName}
        className="inline-flex min-h-11 min-w-9 items-center justify-center gap-2 rounded-lg px-0.5 text-[15px] font-bold text-[var(--color-text)] no-underline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--color-accent)]"
      >
        {content}
      </Link>
    );
  }

  // Внутри под-карты бренд-блок несёт ведущую кнопку «назад» и не ведёт на главную ссылкой —
  // навигацию домой берёт на себя стрелка.
  if (onBack || actionSlot) {
    // На мобильном бренд-блок тянется на всю ширину строки (actionSlot = поиск справа);
    // на desktop под-карты остаются на высоте поля поиска, а длинные подписи живут в ширине.
    const widthClass = className ?? (actionSlot ? "w-full" : "w-[430px] max-w-[min(430px,calc(100vw-32px))] flex-none");

    return (
      <div className={`flex h-12 min-w-0 items-center gap-2 overflow-hidden rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 text-[15px] font-bold text-[var(--color-text)] shadow-[var(--shadow-rest)] transition-[box-shadow,border-color] duration-150 ${widthClass}`}>
        {onBack ? (
          <>
            <IconButton size="sm" type="button" aria-label="На главную карту" onClick={onBack}>
              <ArrowLeftIcon aria-hidden="true" size={18} />
            </IconButton>
            <span className="flex w-max max-w-full min-w-0 flex-auto items-center gap-2">{content}</span>
          </>
        ) : (
          <a
            className="flex w-max max-w-full min-w-0 flex-auto items-center gap-2 text-[var(--color-text)] no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
            href={import.meta.env.BASE_URL}
            aria-label={accessibleName}
          >
            {content}
          </a>
        )}
        {actionSlot}
      </div>
    );
  }

  return (
    <a
      className="inline-flex h-12 max-w-[280px] flex-none items-center gap-2.5 overflow-hidden whitespace-nowrap rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-[15px] font-bold text-[var(--color-text)] no-underline shadow-[var(--shadow-rest)] transition-[box-shadow,border-color] duration-150 hover:border-[var(--color-line-strong)] hover:shadow-[var(--shadow-raised)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)] max-[701px]:max-w-[210px] max-[520px]:max-w-[170px] max-[520px]:gap-2 max-[520px]:px-2.5"
      href={import.meta.env.BASE_URL}
      aria-label={accessibleName}
    >
      {content}
    </a>
  );
}
