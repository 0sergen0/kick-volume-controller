function applyPlayerVolume(event) {
  const slider = event.target;
  if (!(slider instanceof HTMLElement) ||
      !slider.matches('[role="slider"]') ||
      !slider.closest('[class~="group/volume"]')) return;

  if (typeof event.detail !== "string" || event.detail === "") return;
  const volume = Number(event.detail);
  const maximum = Number(slider.getAttribute("aria-valuemax"));
  if (!Number.isFinite(volume) || volume < 0 || volume > 1 || maximum <= 0) return;

  // Use the same controlled slider callback that Kick calls when the thumb is
  // dragged. Writing to the video alone leaves the player's IVS volume stale.
  const fiberKey = Object.keys(slider).find((key) => key.startsWith("__reactFiber$"));
  for (let fiber = slider[fiberKey]; fiber; fiber = fiber.return) {
    const props = fiber.memoizedProps;
    if (props?.max === maximum && Array.isArray(props.value) &&
        typeof props.onValueChange === "function") {
      props.onValueChange([volume * maximum]);
      event.preventDefault();
      return;
    }
  }
}

document.addEventListener("kickscroll:set-player-volume", applyPlayerVolume);
