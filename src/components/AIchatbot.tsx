import React, { useState, useRef, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Send, X, User, RotateCcw, Mic, MicOff, Volume2, VolumeX, ImagePlus } from 'lucide-react';
import { MentorEmblem } from '@/components/BrandIcons';
import { useToast } from '@/components/ui/use-toast';
import { useUser, useAuth } from '@clerk/react';
import { Link } from 'react-router-dom';
import { Separator } from '@/components/ui/separator';
import { sanitizeAiHtml } from '@/lib/sanitizeHtml';
import { usePortalAccess } from '@/hooks/usePortalAccess';
import { portalPersona } from '@/lib/portals';
import { useVoiceChat } from '@/hooks/useVoiceChat';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { useAiQuota } from '@/hooks/useAiQuota';
import type { AiQuotaStatus } from '../../supabase/functions/_shared/aiLimits.ts';

const SUPABASE_URL =
  (import.meta.env.VITE_SUPABASE_URL as string | undefined) ||
  'https://zqfbkmabjhckeyjrnprh.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
const CHAT_ENDPOINT = `${SUPABASE_URL}/functions/v1/ai-chatbot-with-search`;

interface Message {
  id: string;
  text: string;
  sender: 'user' | 'ai' | 'system';
  timestamp: Date;
  isBuiltIn?: boolean;
  imageUrl?: string;
}

const builtInQuestions = [
  "How can I improve my study habits?",
  "What are the best online learning resources?", 
  "How do I manage my time effectively as a student?",
  "Can you help me with career guidance?",
  "How can I build better study groups?",
  "What are effective note-taking techniques?"
];

const AIChatbot = () => {
  const { user, isSignedIn, isLoaded } = useUser();
  const { getToken } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [lastFailed, setLastFailed] = useState<string | null>(null);
  const [attachedImage, setAttachedImage] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  const { portalKey, config: portalConfig } = usePortalAccess();
  const voice = useVoiceChat((text) => setInput(text));
  const isOnline = useOnlineStatus();
  const chatQuota = useAiQuota('chat');
  const { refresh: refreshChatQuota } = chatQuota;

  useEffect(() => {
    if (isOpen && isSignedIn) {
      void refreshChatQuota();
    }
  }, [isOpen, isSignedIn, refreshChatQuota]);

  const handleImagePick = async (file?: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast({ title: 'Unsupported file', description: 'Please attach a PNG, JPG or WEBP image.', variant: 'destructive' });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast({ title: 'Image too large', description: 'Please attach an image under 5MB.', variant: 'destructive' });
      return;
    }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Could not read the image.'));
      reader.readAsDataURL(file);
    }).catch(() => null);
    if (dataUrl) setAttachedImage(dataUrl);
  };

  // Initialize messages based on user authentication status
  useEffect(() => {
    if (!isLoaded) return;

    if (isSignedIn && user) {
      const welcomeMessage: Message = {
        id: '1',
        text: `Hi ${user.firstName || user.fullName || 'there'}! 👋 Welcome to IdeaHub+ AI Assistant. I'm here to help you with your academic journey, study tips, career guidance, and much more!`,
        sender: 'ai',
        timestamp: new Date()
      };

      const suggestionsMessage: Message = {
        id: '2', 
        text: "Here are some popular questions you can ask me, or feel free to type your own:",
        sender: 'system',
        timestamp: new Date()
      };

      setMessages([welcomeMessage, suggestionsMessage]);
    } else {
      const guestMessage: Message = {
        id: '1',
        text: "Hello! I'm your IdeaHub+ AI Assistant. Please sign in to your account to chat with the AI assistant.",
        sender: 'ai',
        timestamp: new Date()
      };
      setMessages([guestMessage]);
    }
  }, [isSignedIn, user, isLoaded]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  type ChatResult =
    | { ok: true; message: string }
    | { ok: false; error: string; retryable: boolean };

  const callChatbot = async (
    textToSend: string,
    history: { role: 'user' | 'assistant'; content: string }[],
    imageDataUrl?: string | null,
  ): Promise<ChatResult> => {
    const token = await getToken();
    if (!isSignedIn || !token) {
      return {
        ok: false,
        error: 'Authentication required. Please sign in to use the AI assistant.',
        retryable: false,
      };
    }

    const context = user
      ? `Signed-in user: ${user.firstName || user.fullName || 'User'}`.slice(0, 200)
      : '';

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45000);

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };
    if (SUPABASE_PUBLISHABLE_KEY) {
      headers.apikey = SUPABASE_PUBLISHABLE_KEY;
    }

    try {
      const response = await fetch(CHAT_ENDPOINT, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          message: textToSend.slice(0, 2000),
          history: history.slice(-10).map((m) => ({
            role: m.role,
            content: m.content.slice(0, 2000),
          })),
          context,
          imageDataUrl: imageDataUrl ?? null,
          persona: portalPersona(portalKey).slice(0, 500),
        }),
        signal: controller.signal,
      });

      const raw = await response.text();
      let payload: {
        success?: boolean;
        message?: string;
        error?: string;
        quota?: Partial<AiQuotaStatus>;
      } = {};
      try {
        payload = raw ? JSON.parse(raw) : {};
      } catch (parseErr) {
        console.error('[AIchatbot] Non-JSON response', {
          status: response.status,
          body: raw.slice(0, 500),
          parseErr,
        });
        return {
          ok: false,
          error: 'AI server returned an invalid response.',
          retryable: true,
        };
      }

      if (payload.quota) {
        chatQuota.applyServerQuota(payload.quota);
      } else if (response.status === 429) {
        chatQuota.markLimitReached();
      }

      if (!response.ok || payload.success === false) {
        console.error('[AIchatbot] Edge function error', {
          status: response.status,
          payload,
        });
        const message =
          payload.error ||
          (response.status === 401 || response.status === 403
            ? 'Authentication required. Please sign in again.'
            : response.status === 429
              ? chatQuota.limitMessage
              : response.status === 402
                ? 'AI service quota exceeded.'
                : response.status >= 500
                  ? 'AI server is unavailable right now.'
                  : 'The AI assistant could not process your request.');
        const retryable = response.status === 0 || response.status >= 500;
        return { ok: false, error: message, retryable };
      }

      if (!payload.message) {
        return {
          ok: false,
          error: 'The AI returned an empty response.',
          retryable: true,
        };
      }

      return { ok: true, message: payload.message };
    } catch (err) {
      const isAbort = err instanceof DOMException && err.name === 'AbortError';
      console.error('[AIchatbot] Network/fetch error', err);
      return {
        ok: false,
        error: isAbort
          ? 'The AI took too long to respond. Please try again.'
          : 'Network connection lost. Check your internet and try again.',
        retryable: true,
      };
    } finally {
      clearTimeout(timeout);
    }
  };

  const sendMessage = async (messageText?: string) => {
    const textToSend = messageText || input.trim();
    const image = attachedImage;
    if ((!textToSend && !image) || isLoading) return;
    if (!isOnline) {
      toast({
        title: 'You are offline',
        description: 'Reconnect to the internet to chat with the AI assistant.',
        variant: 'destructive',
      });
      return;
    }
    if (isSignedIn && chatQuota.isLimitReached) {
      toast({
        title: 'Daily limit reached',
        description: chatQuota.limitMessage,
        variant: 'destructive',
      });
      return;
    }
    if (voice.listening) voice.stopListening();

    const userMessage: Message = {
      id: Date.now().toString(),
      text: textToSend || 'Please look at this image.',
      sender: 'user',
      timestamp: new Date(),
      imageUrl: image ?? undefined,
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput('');
    setAttachedImage(null);
    setIsLoading(true);
    setLastFailed(null);

    // Build bounded history from prior AI/user messages only (skip system/welcome).
    const history = messages
      .filter((m) => m.sender === 'user' || m.sender === 'ai')
      .slice(-10)
      .map((m) => ({
        role: (m.sender === 'user' ? 'user' : 'assistant') as 'user' | 'assistant',
        content: m.text.slice(0, 2000),
      }));

    const firstAttempt = await callChatbot(textToSend, history, image);
    let result: ChatResult = firstAttempt;
    if (firstAttempt.ok === false && firstAttempt.retryable === true) {
      console.info('[AIchatbot] Retrying once after transient failure');
      await new Promise((r) => setTimeout(r, 800));
      result = await callChatbot(textToSend, history, image);
    }

    if (result.ok === true) {
      const aiMessage: Message = {
        id: (Date.now() + 1).toString(),
        text: result.message,
        sender: 'ai',
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, aiMessage]);
      if (voice.voiceReplies) voice.speak(result.message);
    } else {
      const errText = result.error;
      const errorMessage: Message = {
        id: (Date.now() + 1).toString(),
        text: errText,
        sender: 'system',
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, errorMessage]);
      setLastFailed(textToSend);
      toast({
        title: 'AI Assistant',
        description: errText,
        variant: 'destructive',
      });
    }

    setIsLoading(false);
  };

  const handleRetry = () => {
    if (!lastFailed || isLoading) return;
    const text = lastFailed;
    setLastFailed(null);
    // Remove the last error system message before retrying, if any.
    setMessages((prev) => {
      const idx = [...prev].reverse().findIndex((m) => m.sender === 'system');
      if (idx === -1) return prev;
      const realIdx = prev.length - 1 - idx;
      return prev.filter((_, i) => i !== realIdx);
    });
    sendMessage(text);
  };


  const handleBuiltInQuestion = (question: string) => {
    sendMessage(question);
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  return (
    <>
      {/* Floating Study Mentor Button */}
      {!isOpen && (
        <Button
          onClick={() => setIsOpen(true)}
          aria-label="Open IdeaHub+ Study Mentor"
          title="IdeaHub+ Study Mentor"
          className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-50 h-14 w-14 rounded-2xl bg-primary hover:bg-primary/90 text-primary-foreground shadow-xl ring-1 ring-white/15"
          size="icon"
        >
          <MentorEmblem className="h-7 w-7" />
        </Button>
      )}

      {/* Chat Window */}
      {isOpen && (
        <Card className="fixed bottom-3 left-3 right-3 sm:left-auto sm:bottom-6 sm:right-6 z-50 w-auto sm:w-96 max-w-[calc(100vw-1.5rem)] h-[min(580px,calc(100dvh-5rem))] flex flex-col shadow-2xl border-2">
          <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3 bg-gradient-to-r from-primary/5 to-primary/10 shrink-0">
            <CardTitle className="flex flex-col gap-0.5 min-w-0">
              <span className="flex items-center gap-2 text-base sm:text-lg truncate">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-primary-foreground shrink-0">
                  <MentorEmblem className="h-4 w-4" />
                </span>
                <span className="truncate">IdeaHub+ Study Mentor</span>
              </span>
              <span className="text-xs font-normal text-muted-foreground truncate">
                {portalConfig.name} mode
                {isSignedIn ? ` · ${chatQuota.remaining}/${chatQuota.limit} left today` : ''}
              </span>
            </CardTitle>
            <div className="flex items-center gap-1 shrink-0">
              {voice.ttsSupported && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9"
                  aria-label={voice.voiceReplies ? 'Turn off spoken replies' : 'Turn on spoken replies'}
                  onClick={() => {
                    if (voice.voiceReplies) voice.stopSpeaking();
                    voice.setVoiceReplies(!voice.voiceReplies);
                  }}
                >
                  {voice.voiceReplies ? <Volume2 className="h-4 w-4 text-primary" /> : <VolumeX className="h-4 w-4" />}
                </Button>
              )}
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setIsOpen(false)}
                className="h-9 w-9"
                aria-label="Close assistant"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </CardHeader>
          
          <CardContent className="p-0 flex flex-col flex-1 min-h-0">
            <ScrollArea className="flex-1 p-3 sm:p-4">
              <div className="space-y-4">
                {/* Messages */}
                {messages.map((message) => (
                  <div
                    key={message.id}
                    className={`flex items-start gap-2 ${
                      message.sender === 'user' ? 'justify-end' : 'justify-start'
                    }`}
                  >
                    {(message.sender === 'ai' || message.sender === 'system') && (
                      <div className="h-7 w-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center mt-0.5 flex-shrink-0">
                        <MentorEmblem className="h-4 w-4" />
                      </div>
                    )}
                    <div
                      className={`max-w-[82%] min-w-0 p-3 rounded-lg break-words [overflow-wrap:anywhere] ${
                        message.sender === 'user'
                          ? 'bg-primary text-primary-foreground ml-auto'
                          : message.sender === 'system'
                          ? 'bg-accent text-accent-foreground'
                          : 'bg-muted'
                      }`}
                    >
                      {message.imageUrl && (
                        <img
                          src={message.imageUrl}
                          alt="Attachment sent to the AI assistant"
                          className="mb-2 rounded-md max-h-40 w-auto object-cover"
                        />
                      )}
                      <div 
                        className="text-sm whitespace-pre-wrap prose prose-sm max-w-none dark:prose-invert break-words [overflow-wrap:anywhere]"
                        dangerouslySetInnerHTML={{
                          __html: sanitizeAiHtml(message.text)
                        }}
                      />
                      <span className="text-xs opacity-70 mt-1 block">
                        {message.timestamp.toLocaleTimeString([], { 
                          hour: '2-digit', 
                          minute: '2-digit' 
                        })}
                      </span>
                    </div>
                    {message.sender === 'user' && (
                      <User className="h-6 w-6 text-muted-foreground mt-1 flex-shrink-0" />
                    )}
                  </div>
                ))}

                {/* Built-in Questions for signed-in users */}
                {isSignedIn && (
                  <div className="space-y-2">
                    <div className="text-xs text-muted-foreground text-center">
                      Quick Questions:
                    </div>
                    <div className="grid grid-cols-1 gap-2">
                      {builtInQuestions.map((question, index) => (
                        <Button
                          key={index}
                          variant="outline"
                          size="sm"
                          className="text-xs p-2.5 h-auto whitespace-normal text-left justify-start"
                          onClick={() => handleBuiltInQuestion(question)}
                          disabled={isLoading || !isOnline || chatQuota.isLimitReached}
                        >
                          {question}
                        </Button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Sign-in prompt for signed-out users */}
                {!isSignedIn && (
                  <div className="space-y-3 p-4 bg-muted/40 rounded-lg border border-border/60 text-center">
                    <p className="text-sm text-muted-foreground">
                      Sign in to chat with the IdeaHub+ AI assistant ({chatQuota.limit} messages/day).
                    </p>
                    <Link to="/sign-in">
                      <Button className="w-full h-9 text-xs">Sign in to continue</Button>
                    </Link>
                  </div>
                )}

                {/* Typing indicator */}
                {isLoading && (
                  <div className="flex items-start gap-2">
                    <div className="h-7 w-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center mt-0.5 flex-shrink-0">
                      <MentorEmblem className="h-4 w-4" />
                    </div>
                    <div className="bg-muted p-3 rounded-lg flex items-center gap-2">
                      <div className="flex gap-1">
                        <div className="w-2 h-2 bg-primary rounded-full animate-bounce"></div>
                        <div className="w-2 h-2 bg-primary rounded-full animate-bounce" style={{ animationDelay: '0.1s' }}></div>
                        <div className="w-2 h-2 bg-primary rounded-full animate-bounce" style={{ animationDelay: '0.2s' }}></div>
                      </div>
                      <span className="text-xs text-muted-foreground">Thinking...</span>
                    </div>
                  </div>
                )}

                {/* Retry button after a failed send */}
                {!isLoading && lastFailed && (
                  <div className="flex justify-center">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleRetry}
                      className="gap-2"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Retry last message
                    </Button>
                  </div>
                )}
              </div>
              <div ref={messagesEndRef} />
            </ScrollArea>
            
            {/* Input Section - Only show for signed-in users */}
            {isSignedIn && (
              <>
                <Separator />
                <div className="p-4 space-y-2">
                  {chatQuota.isLimitReached && (
                    <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
                      {chatQuota.limitMessage}
                    </div>
                  )}
                  {attachedImage && (
                    <div className="relative inline-block">
                      <img src={attachedImage} alt="Selected attachment preview" className="h-16 rounded-md border border-border" />
                      <Button
                        variant="secondary"
                        size="icon"
                        className="absolute -top-2 -right-2 h-6 w-6"
                        onClick={() => setAttachedImage(null)}
                        aria-label="Remove attached image"
                      >
                        <X className="h-3 w-3" />
                      </Button>
                    </div>
                  )}
                  <div className="flex gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        void handleImagePick(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                    <Button
                      variant="outline"
                      size="icon"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isLoading || chatQuota.isLimitReached}
                      aria-label="Attach an image"
                    >
                      <ImagePlus className="h-4 w-4" />
                    </Button>
                    {voice.sttSupported && (
                      <Button
                        variant={voice.listening ? 'default' : 'outline'}
                        size="icon"
                        onClick={voice.toggleListening}
                        disabled={isLoading || chatQuota.isLimitReached}
                        aria-label={voice.listening ? 'Stop dictation' : 'Speak your question'}
                      >
                        {voice.listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                      </Button>
                    )}
                    <Input
                      value={input}
                      onChange={(e) => setInput(e.target.value.slice(0, 2000))}
                      onKeyPress={handleKeyPress}
                      maxLength={2000}
                      placeholder={
                        chatQuota.isLimitReached
                          ? 'Daily limit reached — resets tomorrow'
                          : voice.listening
                            ? 'Listening…'
                            : 'Ask, speak, or attach a photo…'
                      }
                      disabled={isLoading || chatQuota.isLimitReached}
                      className="flex-1"
                    />
                    <Button
                      onClick={() => sendMessage()}
                      disabled={(!input.trim() && !attachedImage) || isLoading || chatQuota.isLimitReached}
                      size="icon"
                      aria-label="Send message"
                    >
                      <Send className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      )}
    </>
  );
};

export default AIChatbot;