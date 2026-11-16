---
description: Review this repository and pin Claude's recommendations directly on its VibeBlocks architecture map
---

Review the architecture of the CURRENT project. Make concrete, code-grounded suggestions, especially about confusing dependencies, risky flows, single points of failure, untested boundaries, or opportunities to simplify the design.

1. Call get_model (and get_guide if necessary). If no model exists, use /vibeblocks:map first.
2. Inspect the code supporting each suggestion. Avoid invented problems or generic advice.
3. Call set_map_insights with 3-6 concise titles and helpful explanations, each anchored to the **actual** component ID (type node) or exact edge ID from get_views (type edge). Do not use a file path as a target ID.
4. Call show_map so the linked suggestions appear as numbered pins and in the "Claude insights" panel. Never implement changes unless asked and approved through the normal proposal flow.
5. Summarize the top 2-3 improvements and tell the user they can click the pins on the diagram to jump to the relevant location.

$ARGUMENTS
