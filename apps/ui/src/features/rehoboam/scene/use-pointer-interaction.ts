import type { RefObject } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { MarkerHitTarget } from "~/features/rehoboam/engine/input";
import {
  applyHoverDwellTick,
  clearInteractionSelection,
  createInitialInteractionState,
  pickMarkerHitTarget,
  updateInteractionForClick,
  updateInteractionForPointerLeave,
  updateInteractionForPointerMove,
} from "~/features/rehoboam/engine/input";
import type { InteractionState } from "~/features/rehoboam/engine/types";
import type { ComputedEventAngle } from "~/features/rehoboam/layout/compute-angles";
import type { CartesianCoordinate } from "~/features/rehoboam/layout/polar";
import {
  cartesianToPolar,
  polarToCartesian,
  shortestAngularDistance,
} from "~/features/rehoboam/layout/polar";
import type { InstrumentSize } from "~/features/rehoboam/overlay/callout-geometry";

import { getMarkerAnchorRadius } from "./active-event";

// Markers are small on screen, so the hit radius is deliberately generous.
const MARKER_HIT_RADIUS_PX = 28;
const DWELL_TICK_MS = 40;
// Pointer travel before a press becomes a scrub rather than a click.
const DRAG_THRESHOLD_PX = 4;

type UsePointerInteractionInput = Readonly<{
  eventAngles: readonly ComputedEventAngle[];
  instrumentSize: InstrumentSize;
  instrumentRef: RefObject<HTMLElement | null>;
  isEnabled: boolean;
}>;

type PointerInteraction = Readonly<{
  interaction: InteractionState;
  hoveredEventId: string | null;
  selectedEventId: string | null;
  isDragging: boolean;
  clearSelection: () => void;
  selectEvent: (eventId: string) => void;
}>;

// Panels and buttons sit on top of the ring. A press on one belongs to it: read
// as a click on empty ring, it would unpin the event the control acts on.
const isOnControl = (nativeEvent: PointerEvent): boolean =>
  nativeEvent.target instanceof Element &&
  nativeEvent.target.closest("a, aside, button, input, select, textarea") !==
    null;

const getCenter = (instrumentSize: InstrumentSize): CartesianCoordinate => ({
  x: instrumentSize.width / 2,
  y: instrumentSize.height / 2,
});

// While scrubbing we ignore radial distance entirely: sweeping anywhere around
// the ring should pull the nearest marker in angle, which is what makes the
// gesture read as moving through time.
const pickNearestMarkerByAngle = (
  pointerPosition: CartesianCoordinate,
  center: CartesianCoordinate,
  markers: readonly MarkerHitTarget[]
): MarkerHitTarget | null => {
  const pointerPolar = cartesianToPolar(pointerPosition, center);
  let nearest: MarkerHitTarget | null = null;
  let nearestDelta = Number.POSITIVE_INFINITY;

  for (const marker of markers) {
    const markerPolar = cartesianToPolar(marker.position, center);
    const delta = Math.abs(
      shortestAngularDistance(pointerPolar.angleRad, markerPolar.angleRad)
    );

    if (delta < nearestDelta) {
      nearestDelta = delta;
      nearest = marker;
    }
  }

  return nearest;
};

const usePointerInteraction = ({
  eventAngles,
  instrumentSize,
  instrumentRef,
  isEnabled,
}: UsePointerInteractionInput): PointerInteraction => {
  const [interaction, setInteraction] = useState<InteractionState>(
    createInitialInteractionState
  );
  const pressOriginRef = useRef<CartesianCoordinate | null>(null);
  const didDragRef = useRef(false);

  const markers = useMemo<readonly MarkerHitTarget[]>(() => {
    if (instrumentSize.width <= 0 || instrumentSize.height <= 0) {
      return [];
    }

    const center = getCenter(instrumentSize);
    const radius = getMarkerAnchorRadius(instrumentSize);

    return eventAngles.map((eventAngle) => ({
      eventId: eventAngle.event.id,
      eventIds: eventAngle.eventIds,
      position: polarToCartesian(
        { radius, angleRad: eventAngle.angleRad },
        center
      ),
      hitRadiusPx: MARKER_HIT_RADIUS_PX,
    }));
  }, [eventAngles, instrumentSize]);

  const markersRef = useRef<readonly MarkerHitTarget[]>(markers);

  useEffect(() => {
    markersRef.current = markers;
  }, [markers]);

  const instrumentSizeRef = useRef(instrumentSize);

  useEffect(() => {
    instrumentSizeRef.current = instrumentSize;
  }, [instrumentSize]);

  const clearSelection = useCallback(() => {
    setInteraction((current) => clearInteractionSelection(current));
  }, []);

  const selectEvent = useCallback((eventId: string) => {
    setInteraction((current) =>
      updateInteractionForClick({
        interaction: current,
        markerEventId: eventId,
      })
    );
  }, []);

  useEffect(() => {
    const element = instrumentRef.current;

    if (element === null || !isEnabled) {
      return undefined;
    }

    const toLocalPosition = (
      clientX: number,
      clientY: number
    ): CartesianCoordinate => {
      const bounds = element.getBoundingClientRect();

      return { x: clientX - bounds.left, y: clientY - bounds.top };
    };

    const handlePointerMove = (nativeEvent: PointerEvent) => {
      const position = toLocalPosition(
        nativeEvent.clientX,
        nativeEvent.clientY
      );
      const origin = pressOriginRef.current;
      const isPressed = origin !== null;

      if (isPressed && !didDragRef.current) {
        const travelled = Math.hypot(
          position.x - origin.x,
          position.y - origin.y
        );

        if (travelled > DRAG_THRESHOLD_PX) {
          didDragRef.current = true;
        }
      }

      const isScrubbing = isPressed && didDragRef.current;
      const target = isScrubbing
        ? pickNearestMarkerByAngle(
            position,
            getCenter(instrumentSizeRef.current),
            markersRef.current
          )
        : pickMarkerHitTarget(position, markersRef.current);

      setInteraction((current) => {
        const next = updateInteractionForPointerMove({
          interaction: current,
          pointer: { position, isPrimary: nativeEvent.isPrimary },
          markerEventId: target?.eventId ?? null,
          timeMs: nativeEvent.timeStamp,
        });

        if (!isScrubbing) {
          return { ...next, isPointerDown: isPressed, isDragging: false };
        }

        // Scrubbing bypasses dwell: the marker under the sweep is the one shown.
        return {
          ...next,
          isPointerDown: true,
          isDragging: true,
          selectedEventId: target?.eventId ?? next.selectedEventId,
          hoveredEventId: target?.eventId ?? null,
        };
      });
    };

    const handlePointerDown = (nativeEvent: PointerEvent) => {
      if (isOnControl(nativeEvent)) {
        return;
      }

      pressOriginRef.current = toLocalPosition(
        nativeEvent.clientX,
        nativeEvent.clientY
      );
      didDragRef.current = false;
      setInteraction((current) => ({ ...current, isPointerDown: true }));
    };

    const handlePointerUp = (nativeEvent: PointerEvent) => {
      // A release over a panel still ends a press that began on the ring.
      if (pressOriginRef.current === null) {
        return;
      }

      const wasDrag = didDragRef.current;
      const position = toLocalPosition(
        nativeEvent.clientX,
        nativeEvent.clientY
      );

      pressOriginRef.current = null;
      didDragRef.current = false;

      if (wasDrag) {
        setInteraction((current) => ({
          ...current,
          isPointerDown: false,
          isDragging: false,
        }));

        return;
      }

      const target = pickMarkerHitTarget(position, markersRef.current);

      setInteraction((current) => {
        const released = {
          ...current,
          isPointerDown: false,
          isDragging: false,
        };

        if (target === null) {
          return clearInteractionSelection(released);
        }

        // Clicking the pinned marker again releases it.
        if (released.selectedEventId === target.eventId) {
          return clearInteractionSelection(released);
        }

        return updateInteractionForClick({
          interaction: released,
          markerEventId: target.eventId,
        });
      });
    };

    const handlePointerLeave = () => {
      pressOriginRef.current = null;
      didDragRef.current = false;
      setInteraction((current) => updateInteractionForPointerLeave(current));
    };

    element.addEventListener("pointermove", handlePointerMove);
    element.addEventListener("pointerdown", handlePointerDown);
    element.addEventListener("pointerup", handlePointerUp);
    element.addEventListener("pointerleave", handlePointerLeave);
    element.addEventListener("pointercancel", handlePointerLeave);

    return () => {
      element.removeEventListener("pointermove", handlePointerMove);
      element.removeEventListener("pointerdown", handlePointerDown);
      element.removeEventListener("pointerup", handlePointerUp);
      element.removeEventListener("pointerleave", handlePointerLeave);
      element.removeEventListener("pointercancel", handlePointerLeave);
    };
  }, [instrumentRef, isEnabled]);

  // Escape releases a pinned marker.
  useEffect(() => {
    if (!isEnabled) {
      return undefined;
    }

    const handleKeyDown = (nativeEvent: KeyboardEvent) => {
      if (nativeEvent.key === "Escape") {
        clearSelection();
      }
    };

    globalThis.addEventListener("keydown", handleKeyDown);

    return () => {
      globalThis.removeEventListener("keydown", handleKeyDown);
    };
  }, [clearSelection, isEnabled]);

  // The dwell promotion is time-based, so it needs a tick of its own.
  useEffect(() => {
    if (!isEnabled || interaction.hoverCandidateEventId === null) {
      return undefined;
    }

    const intervalId = globalThis.setInterval(() => {
      setInteraction((current) =>
        applyHoverDwellTick({
          interaction: current,
          timeMs: performance.now(),
        })
      );
    }, DWELL_TICK_MS);

    return () => {
      globalThis.clearInterval(intervalId);
    };
  }, [interaction.hoverCandidateEventId, isEnabled]);

  return {
    interaction,
    hoveredEventId: interaction.hoveredEventId,
    selectedEventId: interaction.selectedEventId,
    isDragging: interaction.isDragging,
    clearSelection,
    selectEvent,
  };
};

export { usePointerInteraction };
