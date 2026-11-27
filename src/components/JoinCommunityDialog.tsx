import React, { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import { useUser } from '@clerk/clerk-react';
import { supabase } from '@/integrations/supabase/client';
import { Coins, Lock } from 'lucide-react';
import { motion } from 'framer-motion';

interface JoinCommunityDialogProps {
  community: {
    id: string;
    name: string;
    join_cost_coins: number;
  };
  onJoined?: () => void;
  children?: React.ReactNode;
}

const JoinCommunityDialog = ({ community, onJoined, children }: JoinCommunityDialogProps) => {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [userCoins, setUserCoins] = useState<number>(0);
  const { user } = useUser();
  const { toast } = useToast();

  useEffect(() => {
    if (open && user) {
      fetchUserCoins();
    }
  }, [open, user]);

  const fetchUserCoins = async () => {
    if (!user) return;
    try {
      const { data, error } = await supabase
        .from('user_coins')
        .select('total_coins')
        .eq('user_id', user.id)
        .single();
      
      if (!error && data) {
        setUserCoins(data.total_coins);
      }
    } catch {
      console.error('Error fetching coins');
    }
  };

  const handleJoin = async () => {
    if (!user) {
      toast({
        title: "Authentication Required",
        description: "Please sign in to join communities.",
        variant: "destructive",
      });
      return;
    }

    if (userCoins < community.join_cost_coins) {
      toast({
        title: "Insufficient Coins",
        description: `You need ${community.join_cost_coins} coins to join this community. Keep your daily streak to earn more!`,
        variant: "destructive",
      });
      return;
    }

    setLoading(true);
    try {
      // Use atomic database function to prevent race conditions
      // This function locks the row, validates balance, and performs both
      // coin deduction and membership insertion in a single transaction
      const { data, error } = await supabase
        .rpc('deduct_coins_and_join_community', {
          p_user_id: user.id,
          p_community_id: community.id,
          p_coin_cost: community.join_cost_coins
        });

      if (error) {
        console.error('RPC error:', error);
        throw error;
      }

      // Cast the response to the expected type
      const result = data as { success: boolean; error?: string; remaining_coins?: number } | null;

      // Check the result from the atomic function
      if (!result || !result.success) {
        const errorMessage = result?.error || 'Failed to join community';
        
        if (errorMessage === 'Already a member') {
          toast({
            title: "Already Joined",
            description: "You're already a member of this community!",
          });
        } else if (errorMessage === 'Insufficient coins') {
          toast({
            title: "Insufficient Coins",
            description: `You need ${community.join_cost_coins} coins to join this community.`,
            variant: "destructive",
          });
        } else {
          toast({
            title: "Error",
            description: errorMessage,
            variant: "destructive",
          });
        }
        setOpen(false);
        return;
      }

      // Update local coin state with the remaining coins from the atomic operation
      if (result.remaining_coins !== undefined) {
        setUserCoins(result.remaining_coins);
      }

      toast({
        title: "Welcome!",
        description: `You've successfully joined ${community.name}. ${community.join_cost_coins} coins have been deducted.`,
      });

      setOpen(false);
      onJoined?.();
    } catch {
      console.error('Error joining community');
      toast({
        title: "Error",
        description: "Failed to join community. Please try again.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const canAfford = userCoins >= community.join_cost_coins;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {children || (
          <Button>Join Community</Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-[400px]">
        <DialogHeader>
          <DialogTitle>Join {community.name}</DialogTitle>
          <DialogDescription>
            This community requires coins to join
          </DialogDescription>
        </DialogHeader>
        
        <div className="space-y-6 py-4">
          <motion.div 
            className="flex items-center justify-center gap-4 p-6 bg-gradient-primary rounded-lg text-white"
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.3 }}
          >
            <Coins className="w-12 h-12" />
            <div>
              <p className="text-sm opacity-90">Join Cost</p>
              <p className="text-3xl font-bold">{community.join_cost_coins}</p>
            </div>
          </motion.div>

          <div className="flex items-center justify-between p-4 bg-muted rounded-lg">
            <div className="flex items-center gap-2">
              <Coins className="w-5 h-5 text-primary" />
              <span className="font-semibold">Your Balance:</span>
            </div>
            <span className={`text-xl font-bold ${canAfford ? 'text-green-600' : 'text-destructive'}`}>
              {userCoins}
            </span>
          </div>

          {!canAfford && (
            <motion.div 
              className="flex items-start gap-2 p-4 bg-warning/10 border border-warning rounded-lg"
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
            >
              <Lock className="w-5 h-5 text-warning mt-0.5" />
              <div className="text-sm text-warning">
                <p className="font-semibold mb-1">Insufficient Coins</p>
                <p>Keep your daily login streak to earn more coins and unlock this community!</p>
              </div>
            </motion.div>
          )}

          <div className="flex gap-2">
            <Button 
              variant="outline" 
              onClick={() => setOpen(false)}
              className="flex-1"
            >
              Cancel
            </Button>
            <Button 
              onClick={handleJoin}
              disabled={loading || !canAfford}
              className="flex-1"
            >
              {loading ? 'Joining...' : 'Join Now'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default JoinCommunityDialog;
