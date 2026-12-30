// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { stubRadixDom } from "@/test/radixDom";
import { PipelineStageForm } from "./PipelineStageForm";

beforeAll(stubRadixDom);
afterEach(cleanup);

const pipelines = [
  {
    id: "p1",
    name: "Sales",
    stages: [
      { id: "s1", name: "Lead" },
      { id: "s2", name: "Proposal" },
    ],
  },
  {
    id: "p2",
    name: "Onboarding",
    stages: [
      { id: "o1", name: "Kickoff" },
      { id: "o2", name: "Setup" },
    ],
  },
  { id: "p3", name: "Empty", stages: [] },
];

function setup(stageId = "s1") {
  const onSave = vi.fn();
  render(
    <PipelineStageForm
      pipelines={pipelines}
      current={{ pipelineId: "p1", stageId }}
      saveLabel="Save"
      onSave={onSave}
      onCancel={() => {}}
    />,
  );
  return onSave;
}

function pickPipeline(name: string): void {
  fireEvent.click(screen.getByRole("combobox", { name: "Pipeline" }));
  fireEvent.click(screen.getByRole("option", { name }));
}

const save = () => screen.getByRole("button", { name: "Save" });

it("offers the stages of the picked pipeline and preselects its first one", () => {
  const onSave = setup();
  pickPipeline("Onboarding");
  expect(screen.queryByRole("radio", { name: "Lead" })).toBeNull();
  expect(screen.getByRole("radio", { name: "Kickoff" })).toBeChecked();
  fireEvent.click(save());
  expect(onSave).toHaveBeenCalledWith({ toPipelineId: "p2", toStageId: "o1" });
});

it("leaves the pipeline unnamed when only the stage changes", () => {
  const onSave = setup();
  fireEvent.click(screen.getByRole("radio", { name: "Proposal" }));
  fireEvent.click(save());
  expect(onSave).toHaveBeenCalledWith({ toStageId: "s2" });
});

it("cannot save the place the deal is already in", () => {
  setup();
  expect(save()).toBeDisabled();
  pickPipeline("Onboarding");
  expect(save()).toBeEnabled();
  pickPipeline("Sales");
  expect(screen.getByRole("radio", { name: "Lead" })).toBeChecked();
  expect(save()).toBeDisabled();
});

it("cannot save before a stage is picked, or in a pipeline without stages", () => {
  setup("");
  expect(save()).toBeDisabled();
  pickPipeline("Empty");
  expect(save()).toBeDisabled();
});

it("names no destination while the deal's own place is picked", () => {
  setup("s1");
  expect(screen.queryByLabelText("Moves to")).toBeNull();
});

it("spells out the picked pipeline and stage under the shortened stage bar", () => {
  setup("");
  expect(screen.queryByLabelText("Moves to")).toBeNull();
  fireEvent.click(screen.getByRole("radio", { name: "Proposal" }));
  expect(screen.getByLabelText("Moves to")).toHaveTextContent("Sales › Proposal");
  pickPipeline("Onboarding");
  expect(screen.getByLabelText("Moves to")).toHaveTextContent("Onboarding › Kickoff");
  pickPipeline("Empty");
  expect(screen.queryByLabelText("Moves to")).toBeNull();
});
