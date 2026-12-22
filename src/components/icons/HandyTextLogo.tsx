import { useAppearance } from "@/workspace/appearance";

/** The app's name as a wordmark, in whatever the user calls it. */
const HandyTextLogo = ({
  width,
  className,
}: {
  width?: number;
  height?: number;
  className?: string;
}) => {
  const appName = useAppearance((s) => s.appName);
  return (
    <span
      className={`font-display font-semibold leading-none tracking-tight ${className ?? ""}`}
      style={{ fontSize: (width ?? 120) / 3.4 }}
    >
      {appName}
    </span>
  );
};

export default HandyTextLogo;
