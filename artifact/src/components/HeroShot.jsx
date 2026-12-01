import DashboardArt from "./DashboardArt.jsx";

// The picture shown when there is no real screenshot: the use case's industry scene with its
// own dashboard window floating in front, like a product marketing shot.
export default function HeroShot({ uc, hidden, building }) {
  return (
    <div className="hero-shot">
      {uc.coverArt ? <img className="hero-shot-bg" src={uc.coverArt} alt="" draggable="false" /> : <div className="hero-shot-bg fallback" />}
      <div className="hero-shot-window"><DashboardArt uc={uc} hidden={hidden} building={building} /></div>
    </div>
  );
}
