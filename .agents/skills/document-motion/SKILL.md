---
name: document-motion
description: Review and implement microinteractions in Document Assistant when editing chat, citations, files, usage or shadcn controls.
---

# Motion in Document Assistant

Start with the user's action and its visible result. Keep the answer readable throughout.
Use the duration and easing variables in src/app/globals.css. Prefer CSS for simple feedback.

- Keep text input, streamed tokens, tab switches and keyboard navigation immediate. Never animate each token.
- Show a short press response on actionable controls. Keep the hit area stable and allow another click immediately.
- Reveal the source from the right on desktop and from below on mobile. Keep its close control focused, restore the citation on dismissal and preserve scroll.
- Use one entrance per dialog. Polling should change the progress indicator without replaying the list entrance.
- Use opacity and transforms for motion. With reduced motion enabled remove decorative transitions, including shimmer. Keep status text visible.
- Exercise the affected flow with keyboard and touch-sized viewports in both themes. Check reduced motion and screenshots with bun run test:e2e e2e/chat-layout.spec.ts e2e/documents.spec.ts.

Reference: [UX & Motion Principles](https://github.com/NoRoomhere/ux-motion-principles/blob/main/SKILL.md).
