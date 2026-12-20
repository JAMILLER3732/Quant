"use client";

// Routes a function code to its view.

import { useDesk, type VP } from "../kit";
import { BiasView, ClockView, CalendarView, CustomFeedsView, DataView, GuideView, MenuView } from "./desk";
import { AgentsView, FlowView, InstitutionalView, OrderflowView } from "./tape";
import { OptionsView } from "./options";
import { AlphaView, FractalsView, GravityView, PrismView, ResearchView, ScriptsView, SwingView, VisionView } from "./studies";
import { EconBoard, GapView, MacroBoard, NewsBoard, OutlookView, PulseView, SpectrumView } from "./market";
import { BriefView, ChartView, JournalView, LevelsView, PortfolioView, SignalsView, SocialView } from "./trade";

export function FnView({ code, vp }: { code: string; vp: VP }) {
  const { open } = useDesk();
  switch (code) {
    case "CHRT": return <ChartView {...vp} />;
    case "LVLS": return <LevelsView {...vp} />;
    case "BRF": return <BriefView {...vp} />;
    case "JRNL": return <JournalView {...vp} />;
    case "SGNL": return <SignalsView {...vp} />;
    case "PORT": return <PortfolioView {...vp} />;
    case "SOCL": return <SocialView {...vp} />;
    case "OFLW": return <OrderflowView {...vp} />;
    case "FLOW": return <FlowView {...vp} />;
    case "INST": return <InstitutionalView {...vp} />;
    case "AGNT": return <AgentsView {...vp} />;
    case "OPT": return <OptionsView {...vp} />;
    case "PRSM": return <PrismView {...vp} />;
    case "SWNG": return <SwingView {...vp} />;
    case "FRAC": return <FractalsView {...vp} />;
    case "GRAV": return <GravityView {...vp} />;
    case "VISN": return <VisionView {...vp} />;
    case "SCRP": return <ScriptsView {...vp} />;
    case "RSCH": return <ResearchView {...vp} />;
    case "ALPH": return <AlphaView {...vp} />;
    case "PULS": return <PulseView {...vp} />;
    case "SPEC": return <SpectrumView {...vp} />;
    case "MACR": return <MacroBoard {...vp} />;
    case "OUTL": return <OutlookView {...vp} />;
    case "ECON": return <EconBoard {...vp} />;
    case "NEWS": return <NewsBoard />;
    case "GUID": return <GuideView open={open} />;
    case "BIAS": return <BiasView sym={vp.sym} tab={vp.tab} now={vp.now} open={open} />;
    case "CLK": return <ClockView now={vp.now} />;
    case "CAL": return <CalendarView red={false} />;
    case "RED": return <CalendarView red />;
    case "GAP": return <GapView {...vp} />;
    case "DATA": return <DataView />;
    case "FEED": return <CustomFeedsView open={open} />;
    default: return <MenuView open={open} />;
  }
}
