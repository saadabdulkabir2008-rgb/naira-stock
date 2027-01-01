type BrandLogoProps = {
  className?: string;
  compact?: boolean;
};

export default function BrandLogo({ className = "", compact = false }: BrandLogoProps) {
  return (
    <img
      className={`brand-logo ${className}`.trim()}
      src={compact ? "/brand/nairastock-academy-mark.png" : "/brand/nairastock-academy-logo.png"}
      alt="NairaStock Academy"
      width={compact ? "85" : "411"}
      height={compact ? "90" : "113"}
    />
  );
}
