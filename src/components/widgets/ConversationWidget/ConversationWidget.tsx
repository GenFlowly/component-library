import React, { useEffect, useRef } from 'react';
import {
  useConversation,
  useConversationComposer,
  useConversationUI,
  useRunRequests,
} from './ConversationWidgetContext';
import ConversationBlock from './ConversationBlock';
import RunRequestDock from './hitl/RunRequestDock';
import { AskSelectionProvider } from './AskSelectionContext';

/**
 * The conversation surface: one ConversationBlock (request + responses) per
 * entry in the injected block list. Must be rendered inside a
 * ConversationWidgetProvider.
 *
 * When the host renders a scroll container with
 * data-testid="center-section", blocks entering its viewport are reported
 * back through setActiveViewportItem (used e.g. to sync a sidebar outline).
 */
export default function ConversationWidget() {
  const { conversationBlockList, addNewConversationBlockWithId } =
    useConversation();
  const { setActiveViewportItem } = useConversationUI();
  const { canCompose = true } = useConversationComposer();
  const { waiting } = useRunRequests();

  // A sent last turn gets an empty editor after it as soon as it starts
  // generating, so the editor stays on the bottom of the view and a follow-up
  // is always one click away. Each turn gets at most one: the ref also
  // absorbs effect re-runs before the new block reaches the list.
  const lastBlock = conversationBlockList[conversationBlockList.length - 1];
  const lastBlockId = lastBlock?.conversationBlockId;
  const lastBlockSent =
    lastBlock?.status === 'resolved' || lastBlock?.isLoading === true;
  const appendedAfterRef = useRef<string | null>(null);
  useEffect(() => {
    if (!canCompose || !lastBlockId || !lastBlockSent) return;
    if (appendedAfterRef.current === lastBlockId) return;
    appendedAfterRef.current = lastBlockId;
    addNewConversationBlockWithId(`conv-${Date.now()}`);
  }, [canCompose, lastBlockId, lastBlockSent, addNewConversationBlockWithId]);

  useEffect(() => {
    const root = document.querySelector('[data-testid="center-section"]');
    if (!root) return;

    const options = {
      root: root,
      rootMargin: '-10% 0px -70% 0px', // Triggers when element is near the top
      threshold: 0,
    };

    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          const blockId = entry.target.getAttribute('data-block-id');
          const type = entry.target.getAttribute('data-item-type') as
            'request' | 'response';
          if (blockId && type) {
            setActiveViewportItem({ blockId, type });
          }
        }
      });
    }, options);

    // Allow some time for elements to render
    const timeout = setTimeout(() => {
      const elements = document.querySelectorAll('[data-scroll-item="true"]');
      elements.forEach(el => observer.observe(el));
    }, 100);

    return () => {
      clearTimeout(timeout);
      observer.disconnect();
    };
  }, [conversationBlockList, setActiveViewportItem]);

  return (
    <AskSelectionProvider>
      {conversationBlockList.map(block => (
        <ConversationBlock
          key={block.conversationBlockId}
          id={block.conversationBlockId}
        />
      ))}
      {/* A viewer has no composer for a request to take the place of: it
          reads who the run waits for under the last turn. */}
      {!canCompose && waiting[0] && (
        <RunRequestDock
          request={waiting[0].request}
          canAnswer={false}
          answererName={waiting[0].answererName}
          onAnswer={() => undefined}
        />
      )}
    </AskSelectionProvider>
  );
}
