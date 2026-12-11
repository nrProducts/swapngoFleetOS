// The console's signed-out frame: brand header joined to a white form card.
import { ReactNode } from "react";
import logoWhite from "@/assets/logo-wordmark-white.svg";

export function AuthCard({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-white px-4 py-10">
      <div className="w-full max-w-[27rem] overflow-hidden rounded-2xl border border-primary/25 bg-card shadow-card">
        <div className="flex items-center justify-center bg-primary py-5">
          <img src={logoWhite} alt="Swapngo" className="h-6 w-auto" />
        </div>
        <div className="p-7 sm:p-9">{children}</div>
      </div>
      <footer className="mt-8 text-center text-xs text-muted-foreground">
        © {new Date().getFullYear()} Swapngo. All rights reserved.
      </footer>
    </div>
  );
}
