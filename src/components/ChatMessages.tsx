'use client';

import { useState, useEffect, useRef, useMemo, memo } from 'react';
import { useSession } from 'next-auth/react';
import type {
  ChatObject,
  TextDelta,
  TranscriptCitation,
  WebSearchCitation,
  Transcript,
  ChatProgress,
  ChatTopic
} from '@/api/generated/schemas';
import { transcriptProtectedTranscriptGet } from '@/api/generated/endpoints/default/default';
import type { ChatMessagesProps, CitationMetadata } from './ChatMessages/types';
import { formatTimestamp, extractCitations, generateCopyText } from './ChatMessages/utils';
import { MarkdownWithCitations } from './ChatMessages/MarkdownWithCitations';
import { SourcesSection } from './ChatMessages/SourcesSection';

// Renders progress messages, collapsing consecutive duplicates; all pulse.
function ProgressList({ items, className = '' }: { items: ChatProgress[]; className?: string }) {
  const unique = items.reduce((acc, curr) => {
    if (acc.length === 0 || acc[acc.length - 1].progress !== curr.progress) {
      acc.push(curr);
    }
    return acc;
  }, [] as ChatProgress[]);

  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      {unique.map((msg, idx) => (
        <div
          key={idx}
          className="text-foreground-secondary animate-pulse"
        >
          {msg.progress}
        </div>
      ))}
    </div>
  );
}

function ChatMessages({
  messages,
  preFetchedTranscripts = new Map<string, Transcript>(),
  onChatTopic,
  isStreaming = false
}: ChatMessagesProps) {

  const { data: session } = useSession();
  const [transcriptData, setTranscriptData] = useState<Map<string, Transcript>>(preFetchedTranscripts);
  const [webTitles, setWebTitles] = useState<Map<string, string>>(new Map());
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const fetchedIds = useRef<Set<string>>(new Set());
  const fetchedWebUrls = useRef<Set<string>>(new Set());
  const notifiedTopicsRef = useRef<Set<string>>(new Set());
  const fetchingTranscripts = useRef<Map<string, Promise<void>>>(new Map());
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const userHasScrolledUpRef = useRef(false);
  const isAutoScrollingRef = useRef(false);

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) {
      return;
    }

    if (userHasScrolledUpRef.current) {
      return;
    }

    isAutoScrollingRef.current = true;

    requestAnimationFrame(() => {
      if (container && !userHasScrolledUpRef.current) {
        container.scrollTop = container.scrollHeight;
        setTimeout(() => {
          isAutoScrollingRef.current = false;
        }, 50);
      }
    });
  }, [messages]);

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    const handleScroll = () => {
      if (isAutoScrollingRef.current) {
        return;
      }

      const { scrollTop, scrollHeight, clientHeight } = container;
      const distanceFromBottom = scrollHeight - scrollTop - clientHeight;

      userHasScrolledUpRef.current = distanceFromBottom > 150;
    };

    container.addEventListener('scroll', handleScroll, { passive: true });
    return () => container.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    userHasScrolledUpRef.current = false;

    const timeoutId = setTimeout(() => {
      if (container) {
        container.scrollTop = container.scrollHeight;
      }
    }, 100);

    return () => clearTimeout(timeoutId);
  }, []);

  useEffect(() => {
    preFetchedTranscripts.forEach((_, id) => {
      fetchedIds.current.add(id);
    });
  }, [preFetchedTranscripts]);

  useEffect(() => {
    if (!session?.idToken) return;

    const transcriptIds = new Set<string>();

    messages.forEach((message) => {
      message.content.forEach((chatObject) => {
        if (chatObject.data.type === 'transcript_citation') {
          const citation = chatObject.data as TranscriptCitation;
          transcriptIds.add(citation.transcript_id);
        }
      });
    });

    const fetchTranscripts = async () => {
      const idsToFetch = Array.from(transcriptIds).filter(
        (id) => !fetchedIds.current.has(id) && !fetchingTranscripts.current.has(id)
      );

      if (idsToFetch.length === 0) return;

      const fetchPromises = idsToFetch.map((transcriptId) => {
        fetchedIds.current.add(transcriptId);

        const fetchPromise = (async () => {
          try {
            const response = await transcriptProtectedTranscriptGet(
              { public_id: transcriptId },
              session.idToken ? {
                headers: {
                  Authorization: session.idToken,
                },
              } : undefined
            );
            if (response.status === 200) {
              setTranscriptData((prev) => new Map(prev).set(transcriptId, response.data));
            }
          } catch (err) {
            console.error(`Error fetching transcript ${transcriptId}:`, err);
          } finally {
            fetchingTranscripts.current.delete(transcriptId);
          }
        })();

        fetchingTranscripts.current.set(transcriptId, fetchPromise);
        return fetchPromise;
      });

      await Promise.allSettled(fetchPromises);
    };

    if (transcriptIds.size > 0) {
      fetchTranscripts();
    }
  }, [messages, session?.idToken]);

  useEffect(() => {
    const webUrls = new Set<string>();

    messages.forEach((message) => {
      message.content.forEach((chatObject) => {
        if (chatObject.data.type === 'web_search_citation') {
          const citation = chatObject.data as WebSearchCitation;
          webUrls.add(citation.url);
        }
      });
    });

    const fetchWebTitles = async () => {
      const urlsToFetch = Array.from(webUrls).filter(
        (url) => !fetchedWebUrls.current.has(url)
      );

      if (urlsToFetch.length === 0) return;

      const batchSize = 5;
      for (let i = 0; i < urlsToFetch.length; i += batchSize) {
        const batch = urlsToFetch.slice(i, i + batchSize);

        await Promise.allSettled(
          batch.map(async (url) => {
            fetchedWebUrls.current.add(url);

            try {
              const response = await fetch(`/api/web-title?url=${encodeURIComponent(url)}`);
              if (response.ok) {
                const data = await response.json();
                if (data.title) {
                  setWebTitles((prev) => new Map(prev).set(url, data.title));
                }
              }
            } catch (err) {
              console.error(`Error fetching title for ${url}:`, err);
            }
          })
        );
      }
    };

    if (webUrls.size > 0) {
      fetchWebTitles();
    }
  }, [messages]);

  const transcriptTitles = useMemo(() => {
    const titles = new Map<string, string>();
    transcriptData.forEach((transcript, id) => {
      titles.set(id, transcript.semantic_title || transcript.title);
    });
    return titles;
  }, [transcriptData]);

  useEffect(() => {
    if (!onChatTopic) return;

    messages.forEach((message) => {
      message.content.forEach((chatObject) => {
        if (chatObject.data.type === 'chat_topic') {
          const topic = chatObject.data as ChatTopic;
          if (topic.chat_topic && !notifiedTopicsRef.current.has(topic.chat_topic)) {
            notifiedTopicsRef.current.add(topic.chat_topic);
            onChatTopic(topic.chat_topic);
          }
        }
      });
    });
  }, [messages, onChatTopic]);

  return (
    <>
      <div ref={scrollContainerRef} className="flex-1 overflow-y-auto p-4 lg:p-6 flex flex-col">
        <div className="max-w-5xl mx-auto w-full space-y-4 flex-1 flex flex-col">
          {messages.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-foreground-tertiary">
              <div className="text-center">
                <svg
                  className="w-16 h-16 mx-auto mb-4 text-foreground-muted"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.5}
                    d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z"
                  />
                </svg>
                <h3 className="text-xl font-medium text-foreground-secondary">Start a conversation</h3>
                <p className="mt-2">Send a message to begin chatting</p>
              </div>
            </div>
          ) : (
            messages.map((message, index) => {
              const citations = extractCitations(message);
              const citationMap = new Map<string, CitationMetadata>();

              citations.forEach((metadata) => {
                if (metadata.type === 'transcript') {
                  const citation = metadata.citation as TranscriptCitation;
                  const key = `transcript-${citation.transcript_id}-${citation.chunk_index}`;
                  citationMap.set(key, metadata);
                } else {
                  const citation = metadata.citation as WebSearchCitation;
                  const key = `web-${citation.url}`;
                  citationMap.set(key, metadata);
                }
              });

              return (
                <div
                  key={message.public_id}
                  className={`flex ${
                    message.role === 'user' ? 'justify-end' : 'justify-start'
                  }`}
                >
                  <div
                    className={`${
                      message.role === 'user'
                        ? 'max-w-[70%] flex flex-col items-end'
                        : 'w-full text-foreground'
                    }`}
                  >
                    <div className={`${
                      message.role === 'user'
                        ? 'bg-background-secondary text-foreground rounded-2xl px-4 py-3 w-full'
                        : ''
                    }`}>
                      <div className="flex items-start gap-3">
                        <div className="flex-1 min-w-0">
                          <div className="break-words">
                            {(() => {
                              const hasTextDeltas = message.content.some(
                                (obj) => obj.data.type === 'text_delta'
                              );
                              const hasCitations = message.content.some(
                                (obj) => obj.data.type === 'transcript_citation' || obj.data.type === 'web_search_citation'
                              );
                              const hasActualContent = hasTextDeltas || hasCitations;

                              // Collect trailing progress items: all consecutive chat_progress
                              // items at the end of content (after the last text/citation).
                              const trailingProgressMessages: ChatProgress[] = [];
                              for (let i = message.content.length - 1; i >= 0; i--) {
                                const obj = message.content[i];
                                if (obj.data.type === 'chat_progress') {
                                  trailingProgressMessages.unshift(obj.data as ChatProgress);
                                } else {
                                  break;
                                }
                              }
                              if (message.role === 'assistant' && !hasActualContent) {
                                const allProgress = message.content
                                  .filter((obj) => obj.data.type === 'chat_progress')
                                  .map((obj) => obj.data as ChatProgress);

                                return allProgress.length > 0 ? (
                                  <ProgressList items={allProgress} />
                                ) : (
                                  <div className="flex items-center gap-1.5 py-1">
                                    <span className="typing-dot w-2 h-2 bg-primary-400 rounded-full"></span>
                                    <span className="typing-dot w-2 h-2 bg-primary-400 rounded-full"></span>
                                    <span className="typing-dot w-2 h-2 bg-primary-400 rounded-full"></span>
                                  </div>
                                );
                              }

                              return (
                                <>
                                  {(() => {
                                    const content = message.content.filter(
                                      (obj) => obj.data.type !== 'chat_progress' && obj.data.type !== 'chat_topic'
                                    );

                                    if (content.length === 0) {
                                      return null;
                                    }

                                    const segments: Array<{ type: 'text' | 'citation'; content: string | ChatObject }> = [];
                                    let currentTextGroup: string[] = [];

                                    const flushTextGroup = () => {
                                      if (currentTextGroup.length > 0) {
                                        segments.push({
                                          type: 'text',
                                          content: currentTextGroup.join('')
                                        });
                                        currentTextGroup = [];
                                      }
                                    };

                                    content.forEach((chatObject) => {
                                      if (chatObject.data.type === 'text_delta') {
                                        currentTextGroup.push((chatObject.data as TextDelta).delta);
                                      } else {
                                        flushTextGroup();

                                        segments.push({
                                          type: 'citation',
                                          content: chatObject
                                        });
                                      }
                                    });

                                    flushTextGroup();

                                    if (segments.length === 0) {
                                      return null;
                                    }

                                    return (
                                      <MarkdownWithCitations
                                        segments={segments}
                                        citationMap={citationMap}
                                        transcriptTitles={transcriptTitles}
                                        webTitles={webTitles}
                                        transcriptData={transcriptData}
                                      />
                                    );
                                  })()}
                                  {trailingProgressMessages.length > 0 && (
                                    <ProgressList items={trailingProgressMessages} className="mt-2" />
                                  )}
                                </>
                              );
                            })()}
                          </div>

                          {message.role === 'assistant' && (
                            <>
                              <SourcesSection
                                citations={citations}
                                transcriptTitles={transcriptTitles}
                                webTitles={webTitles}
                              />
                              {!(isStreaming && index === messages.length - 1) && (
                                <div className="flex justify-start mt-2">
                                  <button
                                    onClick={() => {
                                      const text = generateCopyText(
                                        message,
                                        citations,
                                        citationMap,
                                        transcriptTitles,
                                        webTitles
                                      );
                                      navigator.clipboard.writeText(text);
                                      setCopiedMessageId(message.public_id);
                                      setTimeout(() => setCopiedMessageId(null), 2000);
                                    }}
                                    className="p-1.5 text-foreground-tertiary hover:text-foreground-secondary hover:bg-background-tertiary rounded-lg transition-colors group relative"
                                  >
                                    <span className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2 py-1 text-xs font-medium text-white bg-gray-900 rounded opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap z-10 shadow-sm">
                                      {copiedMessageId === message.public_id ? 'Copied!' : 'Copy'}
                                    </span>
                                    {copiedMessageId === message.public_id ? (
                                      <svg className="w-4 h-4 text-green-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                                      </svg>
                                    ) : (
                                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                                      </svg>
                                    )}
                                  </button>
                                </div>
                              )}
                            </>
                          )}

                        </div>
                      </div>
                    </div> {/* Close Inner Bubble */}

                    {message.role === 'user' && (
                      <div className="flex items-center justify-end mt-1 gap-4 w-full px-1">
                        <p className="text-xs text-foreground-tertiary">
                          {formatTimestamp(message.created_on)}
                        </p>
                        <button
                          onClick={() => {
                            const text = generateCopyText(
                              message,
                              citations,
                              citationMap,
                              transcriptTitles,
                              webTitles
                            );
                            navigator.clipboard.writeText(text);
                            setCopiedMessageId(message.public_id);
                            setTimeout(() => setCopiedMessageId(null), 2000);
                          }}
                          className="p-1.5 text-foreground-tertiary hover:text-foreground-secondary hover:bg-background-tertiary rounded-lg transition-colors group relative"
                        >
                          <span className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2 py-1 text-xs font-medium text-white bg-gray-900 rounded opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap z-10 shadow-sm">
                            {copiedMessageId === message.public_id ? 'Copied!' : 'Copy'}
                          </span>
                          {copiedMessageId === message.public_id ? (
                            <svg className="w-4 h-4 text-green-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                            </svg>
                          ) : (
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                            </svg>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>
      </div>
    </>
  );
}

export default memo(ChatMessages, (prevProps, nextProps) => {
  if (prevProps.messages === nextProps.messages &&
      prevProps.preFetchedTranscripts === nextProps.preFetchedTranscripts &&
      prevProps.isStreaming === nextProps.isStreaming) {
    return true;
  }

  return false;
});
