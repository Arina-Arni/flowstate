# FlowState: The Workflow Builder

**Automate the boring stuff.** FlowState is a visual workflow builder: connect a trigger to actions on a canvas, run the workflow on sample data, and watch every step execute with a full log of inputs, outputs and errors.

Built for **Glitch the Forkship · Problem 15 (FlowState)** in a 5-hour hackathon.

![A branching workflow after a run: the Yes path ran, the No path was skipped](docs/screenshot-branching.jpg)

## Try it in 60 seconds

1. Open the app. Three workflows are pre-loaded.
2. **Meeting note → Task** is selected. Press **▶ Run** (or `Ctrl + Enter`).
3. Watch the steps light up one by one. Open **Run & logs** to see what each step received and produced.
4. Open **Output** to see the task it created, and the notification it sent.
5. Open **Big order alert (needs fixing)**. It has two deliberate bugs:
   - It refuses to run and tells you exactly which step has an empty message. Click the link, fill it in.
   - Run again. *Shout the customer name* fails with: `Field "customerName" was not found in the input. Available fields: orderId, customer, amount…`. Change the field to `customer` and run: it now succeeds.
6. Press **✨ Describe it** and type what should happen, for example:
   *"When someone signs up, if the plan is pro create a high priority task to call them and send a success alert, otherwise mark them as nurture"*.
   FlowState shows what it understood, then builds the workflow on the canvas, ready to run.

## ✨ Describe it: plain English → workflow

![Describe it dialog showing the steps FlowState understood from a sentence](docs/screenshot-describe.jpg)

Write a workflow the way you would say it. FlowState recognises:

- **Triggers:** "when a new note arrives", "when someone signs up", "when a new order comes in", or a manual run
- **Actions:** "clean up / uppercase / lowercase / shorten the title", "set stage to …", "mark them as …", "create a high priority task to call them due tomorrow", "notify me", "send a success alert", "wait 2 seconds"
- **One branch:** "if the plan is pro …, otherwise …", "if the amount is over 100 …"
- **Quoted text** is used as-is: `notify me "Order shipped!"`

It shows a preview of every step it understood, and lists anything it did not understand instead of guessing. The parser is **rule-based and runs entirely in the browser** (`src/engine/describe.js`): no AI service, no API key, and nothing leaves your machine. That keeps the demo reliable offline.

## Features

| Brief requirement | Status |
| --- | --- |
| Create a workflow with a name and description | ✅ Saved automatically in the browser (localStorage) |
| Choose a trigger: manual run or new sample record | ✅ Manual run with editable JSON input, or one of 3 built-in record sources (notes, signups, orders) |
| Add one or more actions | ✅ 6 step types: Format text, Set field, If / else, Create task, Show notification, Wait |
| Run the workflow against sample input | ✅ Animated, step by step, with slow-motion toggle |
| Step-by-step execution results and errors | ✅ Per-step log with input/output JSON, duration, warnings, chosen branch |
| Errors and invalid configuration shown clearly | ✅ Problems shown on the node, in the form, in the run panel, and in the header before you run |
| **Stretch:** drag-and-drop node canvas | ✅ Built with React Flow: drag steps in, connect them, delete with `Delete` |
| **Stretch:** conditional branches | ✅ If / else step with Yes and No outputs; the untaken branch is skipped |
| **Stretch:** export/import workflows as JSON | ✅ Export JSON / Import buttons (imports are validated and get fresh ids) |

Extras: **✨ Describe it** (plain-English sentence → workflow), 3 templates (including a deliberately broken one for debugging), run history per workflow, `{{placeholder}}` templating with clickable field suggestions, loop detection, warnings for steps that are not connected, enable/disable switch, `Ctrl + Enter` to run.

![A failed run: the failing step is red and the log explains why](docs/screenshot-error.jpg)

## Run locally

Requires Node.js 18+.

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # engine tests (node:test, no extra dependencies)
npm run build    # production build in dist/
```

## How it works

```
src/
  engine/            pure JavaScript, no React: also runs under Node for tests
    actions.js       every step type: form fields, summary, validation and run()
    engine.js        analyzeWorkflow() static checks · runWorkflow() execution
    templates.js     node/edge/workflow factories and the 3 starter templates
    describe.js      "Describe it": rule-based plain-English → workflow parser
    samples.js       built-in sample records for the "new sample record" trigger
    storage.js       localStorage persistence and JSON import/export
    util.js          ids, {{placeholder}} templates, field paths
  components/        React UI: canvas, step node, inspector, run panel, output
  App.jsx            state, wiring and run orchestration
tests/              engine tests (templates, branching, errors, import/export) and parser tests
```

**Execution model.** The engine orders the steps topologically from the trigger. A step runs when at least one incoming connection is active: its source succeeded and, for an If / else source, the connection is on the chosen branch. Each step receives its parent's output, so data flows down the graph. The first failing step stops the run and the rest are marked *skipped*. Before running, `analyzeWorkflow` checks the trigger, every step's config, loops, and steps that are not connected.

**Data model** (matching the brief):

- **Workflow**: `id, name, description, enabled, triggerType, nodes, edges, testInput, createdAt, updatedAt`
- **Step**: a canvas node `{ id, position, data: { kind (actionType), label, config } }`. Its *order* is computed from the graph and shown on the node as "Step N".
- **Run**: `{ id, workflowId, input, status, logs[], effects[], startedAt, durationMs, error }`. Each log entry has the step, status, input, output, message, warnings and duration.

## Safety, privacy and what is simulated

- Execution is **sandboxed to built-in actions**. There is no way to run arbitrary code, and no network calls are made.
- **Simulated:** "Create task" adds to an in-app task list, and "Show notification" shows an in-app toast. Neither talks to real services (no email, Slack or calendar integrations, and no credentials anywhere).
- The **"new sample record" trigger** uses built-in sample data and runs when you press Run. There is no background scheduler or webhook listener.
- All data stays in your browser's localStorage. There is no backend, no login and no multi-user support.

## AI assistance

This project was built with help from an AI coding assistant (Claude Code).
