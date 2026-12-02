import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  Badge,
  Button,
  CollapsiblePanel,
  EmptyState,
  Field,
  Panel,
  PanelHeader,
  Skeleton,
  Slider,
  Stat,
  Toggle,
} from "./index";

describe("UI primitives", () => {
  it("renders all shared primitives without crashing", () => {
    const { getByText } = render(
      <div>
        <Panel>
          <PanelHeader title="Test Panel" />
          <Stat label="Peak" value={42} />
          <Field label="Gas" valueText="4 ppm">
            <Slider min={0} max={100} value={4} onChange={() => {}} />
          </Field>
          <Button variant="primary">Run</Button>
          <Button iconOnly aria-label="Close">
            X
          </Button>
          <Badge variant="level" level="HIGH">
            HIGH
          </Badge>
          <Toggle pressed={true} onToggle={() => {}}>
            Helmet
          </Toggle>
          <EmptyState title="Empty" description="No items" />
          <Skeleton className="h-4 w-20" />
        </Panel>
        <CollapsiblePanel title="Collapsible" collapsible defaultOpen={false}>
          <span>Hidden</span>
        </CollapsiblePanel>
      </div>
    );

    expect(getByText("Test Panel")).toBeTruthy();
    expect(getByText("Run")).toBeTruthy();
    expect(getByText("HIGH")).toBeTruthy();
  });
});
