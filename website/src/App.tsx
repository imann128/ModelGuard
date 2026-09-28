import Nav from "./components/Nav";
import Hero from "./components/Hero";
import RigorBand from "./components/RigorBand";
import SlimBar from "./components/SlimBar";
import FeatureSection from "./components/FeatureSection";
import Stack from "./components/Stack";
import ClosingCTA from "./components/ClosingCTA";
import Footer from "./components/Footer";

export default function App() {
  return (
    <div className="flex min-h-screen w-full flex-col items-stretch overflow-x-hidden bg-ivory">
      <Nav />
      <Hero />
      <RigorBand />
      <SlimBar />
      <FeatureSection />
      <Stack />
      <ClosingCTA />
      <Footer />
    </div>
  );
}
