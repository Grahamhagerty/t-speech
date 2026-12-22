// The app's mark, in place of upstream's hand. Kept under its old name so
// upstream changes to the screens using it still merge. Drawn in the user's
// highlight color; the source files are in design/logo.
const HandyHand = ({
  width,
  height,
  className = "",
}: {
  width?: number | string;
  height?: number | string;
  className?: string;
}) => (
  <svg
    width={width || 128}
    height={height || 48}
    viewBox="0 0 64 24"
    className={`text-logo-primary ${className}`}
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <path
      d="M2 15C5 15 5 10.5 8.5 10.5S12 20 15 20S18.5 3 22 3S25.5 20 29 20S32.5 10.5 36 10.5S40 15 43 15H55"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.7"
      strokeLinecap="round"
    />
    <circle cx="61" cy="15" r="2" fill="currentColor" />
  </svg>
);

export default HandyHand;
