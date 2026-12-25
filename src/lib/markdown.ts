// Build-time Markdown extras. They add HTML only, never client JavaScript.
import { satteriHeadingIdsPlugin } from '@astrojs/markdown-satteri';
import type { HastPluginInput } from 'satteri';

/** The "#" itself is drawn in CSS: text here would end up in the table of contents. */
const headingAnchors: HastPluginInput = {
  name: 'heading-anchors',
  element: {
    filter: ['h2', 'h3', 'h4'],
    visit(node, ctx) {
      const id = node.properties?.id;
      if (typeof id !== 'string' || !id || !ctx.textContent(node).trim()) return;
      ctx.appendChild(node, {
        type: 'element',
        tagName: 'a',
        properties: { className: ['heading-anchor'], href: `#${encodeURIComponent(id)}`, ariaLabel: 'Permalink' },
        children: [],
      });
    },
  },
};

/** Wide tables scroll inside a wrapper, so the table keeps its semantics. */
const scrollableTables: HastPluginInput = {
  name: 'scrollable-tables',
  element: {
    filter: ['table'],
    visit(node, ctx) {
      ctx.wrapNode(node, {
        type: 'element',
        tagName: 'div',
        properties: { className: ['table-scroll'], tabIndex: 0, role: 'region', ariaLabel: 'Scrollable table' },
        children: [],
      });
    },
  },
};

/** Focusable so the keyboard can scroll it; the wrapper holds the copy button. */
const codeBlocks: HastPluginInput = {
  name: 'code-blocks',
  element: {
    filter: ['pre'],
    visit(node, ctx) {
      ctx.setProperty(node, 'tabIndex', 0);
      ctx.wrapNode(node, { type: 'element', tagName: 'div', properties: { className: ['code-block'] }, children: [] });
    },
  },
};

// Astro assigns heading ids after user plugins, so run its plugin early for the anchors to link to.
export const hastPlugins = [satteriHeadingIdsPlugin(), headingAnchors, scrollableTables, codeBlocks];
