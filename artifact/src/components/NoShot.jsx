import { useI18n } from "../i18n.js";
import Icon from "./Icon.jsx";

// Shown wherever a use case has no real screenshot. No stock or drawn art.
export default function NoShot({ status }) {
  const { t } = useI18n();
  return (
    <div className="noshot" role="img" aria-label={t("no_screenshot")}>
      <Icon name="file" size={26} stroke={1.6} />
      <b>{t("no_screenshot")}</b>
      {status && status !== "ready" && <span className={`vpill v-${status}`}>{t(`v_${status}`)}</span>}
    </div>
  );
}

export function VerifyPill({ status }) {
  const { t } = useI18n();
  return <span className={`vpill v-${status}`}>{t(`v_${status}`)}</span>;
}
