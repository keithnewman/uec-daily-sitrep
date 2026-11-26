import { useEffect, useRef } from "react";
import { Button, ComboBox, Header, Input, Label, ListBox, ListBoxItem, ListBoxSection, Popover } from "react-aria-components";
import type { Place, PlaceOption } from "../data/places";

interface AreaPickerProps {
  options: PlaceOption[];
  value: Place;
  onChange: (place: Place) => void;
}

/**
 * A searchable combobox of England, the regions and every trust, grouped by
 * region. Typing filters the list ("royal", "RH8"). React Aria provides the
 * keyboard behaviour and ARIA roles of the WAI-ARIA combobox pattern.
 */
export function AreaPicker({ options, value, onChange }: AreaPickerProps) {
  // React Aria closes the list on any page scroll. Focusing the input (Tab, or the
  // refocus as the list opens) can scroll it into view on a short screen, which closed
  // the list as soon as it opened. Ignore scrolls just after focus. The listener is on
  // window in the capture phase and registered before React Aria's, so it runs first.
  const focusedAt = useRef(0);
  useEffect(() => {
    const ignoreScrollAfterFocus = (e: Event) => {
      if (performance.now() - focusedAt.current < 500) e.stopImmediatePropagation();
    };
    window.addEventListener("scroll", ignoreScrollAfterFocus, true);
    return () => window.removeEventListener("scroll", ignoreScrollAfterFocus, true);
  }, []);
  const selectedLabel = options.find((o) => o.id === value)?.label;
  const groups = [...new Set(options.map((o) => o.group))];
  return (
    <ComboBox
      className="combo field"
      selectedKey={value}
      onSelectionChange={(key) => key != null && onChange(String(key))}
      menuTrigger="focus"
    >
      <Label>Area</Label>
      <div className="combo-field">
        {/* Select the current area on focus, so typing replaces it instead of adding to it.
            React Aria refocuses the input as the list changes, so only do this while the
            text is still the chosen area's label (the user hasn't started typing). */}
        <Input
          className="combo-input"
          onFocus={(e) => {
            focusedAt.current = performance.now();
            if (e.currentTarget.value === selectedLabel) e.currentTarget.select();
          }}
        />
        {/* The arrow is drawn in CSS, so it isn't read as the button's visible label. */}
        <Button className="combo-btn" aria-label="Show all areas" />
      </div>
      <Popover className="combo-pop" placement="bottom start">
        <ListBox className="combo-list">
          {groups.map((g) => (
            <ListBoxSection key={g} className="combo-section">
              <Header className="combo-header">{g}</Header>
              {options
                .filter((o) => o.group === g)
                .map((o) => (
                  <ListBoxItem key={o.id} id={o.id} textValue={o.label} className="combo-item">
                    {o.label}
                  </ListBoxItem>
                ))}
            </ListBoxSection>
          ))}
        </ListBox>
      </Popover>
    </ComboBox>
  );
}
