import { Fira_Code, IBM_Plex_Mono, JetBrains_Mono, Source_Code_Pro, Space_Mono } from "next/font/google";

// Editor fonts selectable in settings. Only JetBrains Mono (the default) is
// preloaded; the others download on demand when a user picks them.
export const jetbrains = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains", display: "swap" });
export const fira = Fira_Code({ subsets: ["latin"], variable: "--font-fira", display: "swap", preload: false });
export const plex = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "600"], variable: "--font-plex", display: "swap", preload: false });
export const source = Source_Code_Pro({ subsets: ["latin"], variable: "--font-source", display: "swap", preload: false });
export const space = Space_Mono({ subsets: ["latin"], weight: ["400", "700"], variable: "--font-space", display: "swap", preload: false });

export const fontVars = [jetbrains, fira, plex, source, space].map((f) => f.variable).join(" ");
