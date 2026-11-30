import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/components/ui/use-toast';
import { useUser } from '@clerk/react';
import { supabase } from '@/integrations/supabase/client';
import { communitySchema } from '@/lib/validations';
import { usePolicyAcceptance } from '@/hooks/usePolicyAcceptance';
import { PolicyAcceptanceDialog } from '@/components/safety/PolicyAcceptanceDialog';
import { Plus } from 'lucide-react';

interface InterestCategory {
  id: string;
  name: string;
  description: string;
  icon: string;
  color: string;
}

interface CreateCommunityDialogProps {
  children?: React.ReactNode;
  onCommunityCreated?: () => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

const NEW_CATEGORY = 'new';

const CreateCommunityDialog = ({ children, onCommunityCreated, open: controlledOpen, onOpenChange }: CreateCommunityDialogProps) => {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen !== undefined ? controlledOpen : internalOpen;
  const handleOpenChange = (newOpen: boolean) => {
    if (onOpenChange) {
      onOpenChange(newOpen);
    } else {
      setInternalOpen(newOpen);
    }
  };
  const [loading, setLoading] = useState(false);
  const [interests, setInterests] = useState<InterestCategory[]>([]);
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    interestCategoryId: '',
    purpose: '',
    join_cost_coins: 25,
  });
  const [newCategory, setNewCategory] = useState('');
  const [userBackground, setUserBackground] = useState<string | null>(null);
  
  const { user } = useUser();
  const { toast } = useToast();
  const {
    gateOpen,
    setGateOpen,
    pendingActionLabel,
    acceptPolicies,
    isAccepting,
    requirePolicyAcceptance,
  } = usePolicyAcceptance();

  useEffect(() => {
    fetchInterests();
    if (user) {
      fetchUserProfile();
    }
  }, [user]);

  const fetchUserProfile = async () => {
    if (!user) return;
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('background, expertise')
        .eq('user_id', user.id)
        .single();
      
      if (!error && data) {
        setUserBackground(data.background);
      }
    } catch {
      console.error('Error fetching profile');
    }
  };

  const fetchInterests = async () => {
    try {
      const { data, error } = await supabase
        .from('interest_categories')
        .select('*')
        .order('name');
      
      if (error) throw error;
      setInterests(data || []);
    } catch {
      console.error('Error fetching interests');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      toast({
        title: "Authentication Required",
        description: "Please sign in to create a community.",
        variant: "destructive",
      });
      return;
    }

    // Check if user has background/expertise
    if (!userBackground || userBackground.trim().length < 10) {
      toast({
        title: "Background Required",
        description: "Please add your background and expertise in your profile before creating a community. This helps verify your eligibility.",
        variant: "destructive",
      });
      return;
    }

    if (formData.interestCategoryId === NEW_CATEGORY && newCategory.trim().length < 2) {
      toast({ title: "Validation Error", description: "Type a name for your new category.", variant: "destructive" });
      return;
    }

    // Validate input
    const validation = communitySchema.safeParse({
      name: formData.name,
      description: formData.description,
      category: formData.interestCategoryId,
      purpose: formData.purpose,
      join_cost_coins: formData.join_cost_coins,
    });

    if (!validation.success) {
      toast({
        title: "Validation Error",
        description: validation.error.issues[0].message,
        variant: "destructive",
      });
      return;
    }

    await requirePolicyAcceptance('create a community', async () => {
      await executeCreateCommunity();
    });
  };

  const executeCreateCommunity = async () => {
    if (!user) return;
    setLoading(true);
    try {
      // First, ensure user profile exists
      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('*')
        .eq('user_id', user.id)
        .single();

      if (profileError && profileError.code === 'PGRST116') {
        // Profile doesn't exist, create it
        const { error: createProfileError } = await supabase
          .from('profiles')
          .insert({
            user_id: user.id,
            display_name: user.fullName || user.firstName || 'User',
            avatar_url: user.imageUrl,
          });

        if (createProfileError) throw createProfileError;
      }

      let categoryId = formData.interestCategoryId;
      if (categoryId === NEW_CATEGORY) {
        // `add_interest_category` is newer than the generated database types.
        const addCategory = supabase.rpc.bind(supabase) as unknown as (
          fn: string,
          args: Record<string, string>,
        ) => Promise<{ data: string | null; error: { code?: string; message: string } | null }>;
        const { data, error } = await addCategory('add_interest_category', { p_name: newCategory });
        if (error || !data) throw error ?? new Error('Category was not created');
        categoryId = data;
      }

      // Create the community
      const { data: community, error: communityError } = await supabase
        .from('communities')
        .insert({
          name: formData.name,
          description: formData.description,
          purpose: formData.purpose,
          interest_category_id: categoryId,
          admin_user_id: user.id,
          join_cost_coins: formData.join_cost_coins,
        })
        .select()
        .single();

      if (communityError) throw communityError;

      // Add creator as admin member
      const { error: memberError } = await supabase
        .from('community_members')
        .insert({
          community_id: community.id,
          user_id: user.id,
          role: 'admin',
        });

      if (memberError) throw memberError;

      toast({
        title: "Community Created!",
        description: `${formData.name} has been created successfully. You are now the admin.`,
      });

      setFormData({ name: '', description: '', interestCategoryId: '', purpose: '', join_cost_coins: 25 });
      setNewCategory('');
      void fetchInterests();
      handleOpenChange(false);
      onCommunityCreated?.();
    } catch (err) {
      console.error('Error creating community');
      const failure = err as { code?: string; message?: string };
      toast({
        title: "Error",
        // 23514 is raised by the database's name/description quality check.
        description:
          failure?.code === '23514' && failure.message
            ? failure.message
            : "Failed to create community. Please try again.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        {children || (
          <Button className="w-full">
            <Plus className="w-4 h-4 mr-2" />
            Create Community
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-[500px] max-h-[92dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Create New Community</DialogTitle>
          <DialogDescription>
            Start your own learning community and become the admin. Share knowledge and connect with like-minded learners.
          </DialogDescription>
        </DialogHeader>
        
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label htmlFor="name">Community Name *</Label>
            <Input
              id="name"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              placeholder="Enter community name (max 100 characters)"
              maxLength={100}
              required
            />
            <span className="text-xs text-muted-foreground">{formData.name.length}/100</span>
          </div>

          <div>
            <Label htmlFor="interest">Interest Category *</Label>
            <Select
              value={formData.interestCategoryId}
              onValueChange={(value) => setFormData({ ...formData, interestCategoryId: value })}
              required
            >
              <SelectTrigger>
                <SelectValue placeholder="Select an interest category" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NEW_CATEGORY}>+ Create my own category</SelectItem>
                {interests.map((interest) => (
                  <SelectItem key={interest.id} value={interest.id}>
                    {interest.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {formData.interestCategoryId === NEW_CATEGORY && (
              <Input
                className="mt-2"
                aria-label="New category name"
                placeholder="New category name, e.g. Robotics"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                maxLength={40}
                autoFocus
              />
            )}
          </div>

          <div>
            <Label htmlFor="description">Description *</Label>
            <Textarea
              id="description"
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              placeholder="Describe your community (max 500 characters)"
              maxLength={500}
              required
            />
            <span className="text-xs text-muted-foreground">{formData.description.length}/500</span>
          </div>

          <div>
            <Label htmlFor="purpose">Purpose & Goals *</Label>
            <Textarea
              id="purpose"
              value={formData.purpose}
              onChange={(e) => setFormData({ ...formData, purpose: e.target.value })}
              placeholder="What's the main purpose of this community? What goals do you want to achieve together? (min 10 characters)"
              minLength={10}
              maxLength={500}
              required
            />
            <span className="text-xs text-muted-foreground">{formData.purpose.length}/500</span>
          </div>

          <div>
            <Label htmlFor="join_cost">Join Cost (Coins) *</Label>
            <Input
              id="join_cost"
              type="number"
              min={25}
              max={1000}
              value={formData.join_cost_coins}
              onChange={(e) => setFormData({ ...formData, join_cost_coins: parseInt(e.target.value) || 25 })}
              placeholder="Set coin cost to join (25-1000)"
              required
            />
            <span className="text-xs text-muted-foreground">Members will need to spend this many coins to join your community</span>
          </div>

          {!userBackground && (
            <div className="p-4 bg-warning/10 border border-warning rounded-lg">
              <p className="text-sm text-warning">
                ⚠️ Please add your background and expertise in your <Link to="/profile" className="underline font-semibold">profile</Link> to verify eligibility for creating communities.
              </p>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-4">
            <Button type="button" variant="outline" onClick={() => handleOpenChange(false)} className="hover:scale-105 transition-transform">
              Cancel
            </Button>
            <Button type="submit" disabled={loading} className="hover:scale-105 transition-transform">
              {loading ? 'Creating...' : 'Create Community'}
            </Button>
          </div>
        </form>
      </DialogContent>
      <PolicyAcceptanceDialog
        open={gateOpen}
        onOpenChange={setGateOpen}
        actionLabel={pendingActionLabel}
        isSubmitting={isAccepting}
        onAccept={acceptPolicies}
      />
    </Dialog>
  );
};

export default CreateCommunityDialog;