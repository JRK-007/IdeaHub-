import { useCallback, useEffect, useState } from 'react';
import { useUser } from '@clerk/react';
import { Copy, SmilePlus } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useToast } from '@/hooks/use-toast';

const EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];

export function PostReactions({ postId, text, disabled }: { postId: string; text: string; disabled?: boolean }) {
  const { user } = useUser();
  const { toast } = useToast();
  const [rows, setRows] = useState<{ user_id: string; emoji: string }[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data } = await supabase.from('post_reactions').select('user_id, emoji').eq('post_id', postId);
    setRows(data ?? []);
  }, [postId]);

  useEffect(() => {
    void load();
  }, [load, user?.id]);

  const mine = rows.find((r) => r.user_id === user?.id)?.emoji;

  const react = async (emoji: string) => {
    if (!user || busy) return;
    setOpen(false);
    setBusy(true);
    const { error } =
      mine === emoji
        ? await supabase.from('post_reactions').delete().eq('post_id', postId).eq('user_id', user.id)
        : await supabase
            .from('post_reactions')
            .upsert({ post_id: postId, user_id: user.id, emoji }, { onConflict: 'post_id,user_id' });
    if (error) toast({ title: 'Could not react', description: 'Join the community to react.', variant: 'destructive' });
    await load();
    setBusy(false);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: 'Copied' });
    } catch {
      toast({ title: 'Could not copy', variant: 'destructive' });
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-1">
      {EMOJIS.filter((e) => rows.some((r) => r.emoji === e)).map((e) => (
        <button
          key={e}
          type="button"
          disabled={disabled || busy}
          onClick={() => react(e)}
          aria-pressed={mine === e}
          className={`rounded-full border px-2 py-0.5 text-xs disabled:opacity-50 ${mine === e ? 'border-primary bg-primary/15' : 'border-border'}`}
        >
          {e} {rows.filter((r) => r.emoji === e).length}
        </button>
      ))}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button type="button" disabled={disabled || busy} aria-label="Add reaction" className="rounded p-1 hover:text-primary disabled:opacity-50">
            <SmilePlus className="h-4 w-4" />
          </button>
        </PopoverTrigger>
        <PopoverContent className="flex w-auto gap-1 p-2">
          {EMOJIS.map((e) => (
            <button key={e} type="button" onClick={() => react(e)} aria-label={`React ${e}`} className="rounded p-1 text-xl hover:bg-muted">
              {e}
            </button>
          ))}
        </PopoverContent>
      </Popover>
      <button type="button" onClick={copy} aria-label="Copy post text" className="rounded p-1 hover:text-primary">
        <Copy className="h-4 w-4" />
      </button>
    </div>
  );
}
