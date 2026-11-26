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
        <Input className="combo-input" />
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
