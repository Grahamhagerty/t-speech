import HandyHand from "./HandyHand";

/** The app's mark where upstream shows its mascot. */
const HandyMascot = ({ className = "" }: { className?: string }) => (
  <span className={`grid place-items-center ${className}`}>
    <HandyHand width="100%" height="100%" />
  </span>
);

export default HandyMascot;
