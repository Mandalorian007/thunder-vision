import { Menu } from "lucide-react";
import type { ComponentProps, Ref } from "react";
import { IconButton } from "@/components/icon-button";
import {
  DeviceStats,
  HealthPanel,
  useStats,
  worst,
} from "@/features/devices/device-stats";
import { type View, ViewSwitch } from "@/features/views/view-switch";
import type { Project } from "@/shared/devices";
import { UserMenu } from "./user-menu";

export function TopBar({
  project,
  view,
  onView,
  fresh,
  othersBusy,
  onMenu,
  slotRef,
  onStatsClosed,
  menu,
}: {
  project: Project | undefined;
  view: View;
  onView(view: View): void;
  /** A status page changed since it was last looked at. */
  fresh: boolean;
  /** An agent is working in a project that isn't in view. */
  othersBusy: boolean;
  /** Opens the sidebar's drawer, on a phone. */
  onMenu(): void;
  /** Where the view puts controls of its own. */
  slotRef: Ref<HTMLDivElement>;
  onStatsClosed(): void;
  menu: Omit<ComponentProps<typeof UserMenu>, "health" | "alert">;
}) {
  const stats = useStats(project?.online ? project.device : null);

  return (
    <header className="flex shrink-0 items-center gap-2 border-b bg-background px-1.5 pt-[env(safe-area-inset-top)] md:gap-3 md:pr-2 md:pl-4">
      <IconButton
        label="Projects"
        onClick={onMenu}
        className="relative md:hidden"
      >
        <Menu />
        {othersBusy && (
          <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-bolt" />
        )}
      </IconButton>
      {/* A set width, so the switch stays put from project to project. */}
      <h1 className="min-w-0 truncate text-sm font-semibold md:w-36 md:shrink-0 @min-[60rem]:w-52">
        {project?.name}
      </h1>
      {project && <ViewSwitch view={view} onView={onView} fresh={fresh} />}
      <div className="ml-auto flex h-11 min-w-0 items-center justify-end gap-1 md:h-12 md:gap-2">
        <div ref={slotRef} className="flex min-w-0 items-center" />
        {project && (
          <div className="hidden shrink-0 md:block">
            <DeviceStats
              device={project.device}
              stats={stats}
              onCloseFocus={onStatsClosed}
            />
          </div>
        )}
        <UserMenu
          {...menu}
          health={
            project &&
            stats && <HealthPanel device={project.device} stats={stats} />
          }
          alert={worst(stats)}
        />
      </div>
    </header>
  );
}
