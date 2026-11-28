import { useState, useEffect } from 'react';
import { useUser } from '@clerk/clerk-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Coins, Gift, Calendar, ChevronDown, ChevronUp } from 'lucide-react';
import { toast } from 'sonner';
import { useClerkSupabase } from '@/hooks/useClerkSupabase';
import CoinAnimation from './CoinAnimation';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';

interface UserCoinsResponse {
  coins: number;
  streak: number;
  canClaim: boolean;
  isFirstLogin: boolean;
}

interface ClaimRewardResponse {
  success: boolean;
  coins: number;
  streak: number;
  coinsEarned: number;
  isFirstLogin: boolean;
  error?: string;
}

const DailyReward = () => {
  const { user, isSignedIn } = useUser();
  const { invokeFunction } = useClerkSupabase();
  const [coins, setCoins] = useState(0);
  const [canClaim, setCanClaim] = useState(false);
  const [streak, setStreak] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [showCoinAnimation, setShowCoinAnimation] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isFirstLogin, setIsFirstLogin] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    if (user && isSignedIn) {
      fetchCoinsFromServer();
    }
  }, [user, isSignedIn]);

  const fetchCoinsFromServer = async () => {
    if (!user) return;

    try {
      // Use Clerk JWT authentication for edge function calls
      const { data, error } = await invokeFunction<UserCoinsResponse>('get-user-coins');
      
      if (error) {
        console.error('Failed to fetch coins');
        setLoadFailed(true);
        return;
      }
      setLoadFailed(false);

      if (data) {
        setCoins(data.coins || 0);
        setStreak(data.streak || 0);
        setCanClaim(data.canClaim ?? true);
        setIsFirstLogin(data.isFirstLogin ?? false);
      }
    } catch {
      setLoadFailed(true);
      console.error('Failed to fetch user coins');
    }
  };

  const claimDailyReward = async () => {
    if (!user || !canClaim) return;

    setIsLoading(true);
    
    try {
      // Use Clerk JWT authentication for edge function calls
      const { data, error } = await invokeFunction<ClaimRewardResponse>('claim-daily-reward');
      
      if (error) {
        if (error.message === 'Already claimed today') {
          toast.error('Already claimed today!');
          setCanClaim(false);
        } else {
          toast.error('Failed to claim reward. Please try again.');
        }
        console.error('Failed to claim daily reward');
        return;
      }

      if (data?.success) {
        setShowCoinAnimation(true);
        
        setTimeout(() => {
          setCoins(data.coins);
          setStreak(data.streak);
          setCanClaim(false);

          const rewardMessage = data.isFirstLogin 
            ? `🎉 Welcome bonus! +${data.coinsEarned} coins` 
            : `🎉 Daily reward claimed! +${data.coinsEarned} coins`;

          toast.success(rewardMessage, {
            description: `Streak: ${data.streak} days • Total: ${data.coins} coins`
          });
        }, 1000);
      }
    } catch {
      toast.error('Failed to claim reward. Please try again.');
      console.error('Failed to claim daily reward');
    } finally {
      setIsLoading(false);
    }
  };

  if (!user) return null;

  // Never show a balance or "claimed" state that was not actually loaded.
  if (loadFailed) {
    return (
      <Button variant="outline" size="sm" className="shadow-lg gap-2 bg-card/80" onClick={fetchCoinsFromServer}>
        <Coins className="w-4 h-4 text-yellow-500" />
        Coins unavailable. Retry
      </Button>
    );
  }

  // Collapsed state - just show coin count
  if (!canClaim && !isExpanded) {
    return (
      <>
        <CoinAnimation 
          show={showCoinAnimation} 
          amount={5}
          onComplete={() => setShowCoinAnimation(false)}
        />
        
        <Collapsible open={isExpanded} onOpenChange={setIsExpanded}>
          <CollapsibleTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              className="shadow-lg gap-2 bg-card/80 backdrop-blur-sm hover:bg-card"
            >
              <Coins className="w-4 h-4 text-yellow-500" />
              <span className="font-bold text-yellow-600 dark:text-yellow-400">{coins}</span>
              <ChevronDown className="w-3 h-3" />
            </Button>
          </CollapsibleTrigger>
        </Collapsible>
      </>
    );
  }

  return (
    <>
      <CoinAnimation 
        show={showCoinAnimation} 
        amount={isFirstLogin ? 150 : 5}
        onComplete={() => setShowCoinAnimation(false)}
      />
      
      <Collapsible open={isExpanded || canClaim} onOpenChange={setIsExpanded}>
        <Card className="glass-card hover-lift p-6 max-w-sm mx-auto relative">
          {!canClaim && (
            <CollapsibleTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="absolute top-2 right-2 h-6 w-6 p-0"
              >
                <ChevronUp className="w-3 h-3" />
              </Button>
            </CollapsibleTrigger>
          )}
          
          <div className="text-center space-y-4">
            <div className="flex items-center justify-center gap-2">
              <Coins className="w-6 h-6 text-yellow-500" />
              <span className="text-2xl font-bold text-yellow-500">{coins}</span>
            </div>
            
            <div className="flex items-center justify-center gap-4">
              <Badge variant="secondary" className="flex items-center gap-1">
                <Calendar className="w-3 h-3" />
                {streak} day streak
              </Badge>
            </div>

            <Button
              onClick={claimDailyReward}
              disabled={!canClaim || isLoading}
              className="w-full hover-lift"
              variant={canClaim ? "default" : "secondary"}
            >
              <Gift className="w-4 h-4 mr-2" />
              {isLoading ? 'Claiming...' : canClaim ? (isFirstLogin ? 'Claim Welcome Bonus (150 coins)' : 'Claim Daily Reward') : 'Already Claimed Today'}
            </Button>

            {canClaim && (
              <p className="text-xs text-muted-foreground">
                {isFirstLogin ? 'Welcome! Earn 150 coins on your first day!' : 'Earn 5 coins today!'}
              </p>
            )}
          </div>
        </Card>
      </Collapsible>
    </>
  );
};

export default DailyReward;
