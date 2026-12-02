import WaterTracker from "./components/WaterTracker";

export default function Home() {
  return (
    <main className="container">
      <header className="header">
        <h1>💧 Hydrate</h1>
        <p className="subtitle">Track how much water you drink each day.</p>
      </header>
      <WaterTracker />
    </main>
  );
}
