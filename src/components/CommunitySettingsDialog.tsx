import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/ui/use-toast';
import { supabase } from '@/integrations/supabase/client';
import type { Json } from '@/integrations/supabase/types';
import { Settings, Palette, Shield, FileText } from 'lucide-react';

const settingsSchema = z.object({
  name: z.string().min(3, 'Name must be at least 3 characters').max(100),
  description: z.string().max(500).optional(),
  join_cost_coins: z.number().min(25).max(1000),
  theme_color: z.string().regex(/^#[0-9A-F]{6}$/i, 'Invalid color format'),
  guidelines: z.string().max(5000).optional(),
  contributor_can_post: z.boolean(),
  contributor_can_comment: z.boolean(),
  contributor_requires_approval: z.boolean(),
  moderator_can_delete_posts: z.boolean(),
  moderator_can_ban_users: z.boolean(),
  moderator_can_edit_guidelines: z.boolean(),
});

type SettingsFormData = z.infer<typeof settingsSchema>;

interface CommunitySettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  community: {
    id: string;
    name: string;
    description: string;
    join_cost_coins: number;
    theme_color: string;
    guidelines?: string;
    contributor_settings?: Json | null;
    moderator_settings?: Json | null;
  };
  onSuccess: () => void;
}

const asRecord = (val: Json | null | undefined): Record<string, unknown> =>
  val && typeof val === 'object' && !Array.isArray(val) ? (val as Record<string, unknown>) : {};

const CommunitySettingsDialog = ({ 
  open, 
  onOpenChange, 
  community,
  onSuccess 
}: CommunitySettingsDialogProps) => {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);

  const contrib = asRecord(community.contributor_settings);
  const mod = asRecord(community.moderator_settings);

  const {
    register,
    handleSubmit,
    formState: { errors },
    watch,
    setValue,
  } = useForm<SettingsFormData>({
    resolver: zodResolver(settingsSchema),
    defaultValues: {
      name: community.name,
      description: community.description,
      join_cost_coins: community.join_cost_coins,
      theme_color: community.theme_color || '#3B82F6',
      guidelines: community.guidelines || '',
      contributor_can_post: typeof contrib.can_post === 'boolean' ? contrib.can_post : true,
      contributor_can_comment: typeof contrib.can_comment === 'boolean' ? contrib.can_comment : true,
      contributor_requires_approval: typeof contrib.requires_approval === 'boolean' ? contrib.requires_approval : false,
      moderator_can_delete_posts: typeof mod.can_delete_posts === 'boolean' ? mod.can_delete_posts : true,
      moderator_can_ban_users: typeof mod.can_ban_users === 'boolean' ? mod.can_ban_users : true,
      moderator_can_edit_guidelines: typeof mod.can_edit_guidelines === 'boolean' ? mod.can_edit_guidelines : false,
    },
  });

  const onSubmit = async (data: SettingsFormData) => {
    setLoading(true);
    try {
      const { error } = await supabase
        .from('communities')
        .update({
          name: data.name,
          description: data.description,
          join_cost_coins: data.join_cost_coins,
          theme_color: data.theme_color,
          guidelines: data.guidelines,
          contributor_settings: {
            can_post: data.contributor_can_post,
            can_comment: data.contributor_can_comment,
            requires_approval: data.contributor_requires_approval,
          },
          moderator_settings: {
            can_delete_posts: data.moderator_can_delete_posts,
            can_ban_users: data.moderator_can_ban_users,
            can_edit_guidelines: data.moderator_can_edit_guidelines,
          },
        })
        .eq('id', community.id);

      if (error) throw error;

      toast({
        title: 'Settings Updated',
        description: 'Community settings have been saved successfully.',
      });

      onSuccess();
      onOpenChange(false);
    } catch {
      console.error('Error updating settings');
      toast({
        title: 'Error',
        description: 'Failed to update settings. Please try again.',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Community Settings</DialogTitle>
          <DialogDescription>
            Manage your community settings, roles, and guidelines
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)}>
          <Tabs defaultValue="general" className="w-full">
            <TabsList className="grid w-full grid-cols-2 sm:grid-cols-4 h-auto gap-1 p-1">
              <TabsTrigger value="general">
                <Settings className="w-4 h-4 mr-1" />
                General
              </TabsTrigger>
              <TabsTrigger value="appearance">
                <Palette className="w-4 h-4 mr-1" />
                Theme
              </TabsTrigger>
              <TabsTrigger value="roles">
                <Shield className="w-4 h-4 mr-1" />
                Roles
              </TabsTrigger>
              <TabsTrigger value="guidelines">
                <FileText className="w-4 h-4 mr-1" />
                Guidelines
              </TabsTrigger>
            </TabsList>

            <TabsContent value="general" className="space-y-4">
              <div>
                <Label htmlFor="name">Community Name</Label>
                <Input
                  id="name"
                  {...register('name')}
                  placeholder="Enter community name"
                />
                {errors.name && (
                  <p className="text-sm text-destructive mt-1">{errors.name.message}</p>
                )}
              </div>

              <div>
                <Label htmlFor="description">Description</Label>
                <Textarea
                  id="description"
                  {...register('description')}
                  placeholder="Describe your community"
                  rows={3}
                />
                {errors.description && (
                  <p className="text-sm text-destructive mt-1">{errors.description.message}</p>
                )}
              </div>

              <div>
                <Label htmlFor="join_cost_coins">Join Cost (Coins)</Label>
                <Input
                  id="join_cost_coins"
                  type="number"
                  {...register('join_cost_coins', { valueAsNumber: true })}
                  min={25}
                  max={1000}
                />
                {errors.join_cost_coins && (
                  <p className="text-sm text-destructive mt-1">{errors.join_cost_coins.message}</p>
                )}
              </div>
            </TabsContent>

            <TabsContent value="appearance" className="space-y-4">
              <div>
                <Label htmlFor="theme_color">Theme Color</Label>
                <div className="flex gap-2">
                  <Input
                    id="theme_color"
                    type="color"
                    {...register('theme_color')}
                    className="w-20 h-10"
                  />
                  <Input
                    value={watch('theme_color')}
                    onChange={(e) => setValue('theme_color', e.target.value)}
                    placeholder="#3B82F6"
                  />
                </div>
                {errors.theme_color && (
                  <p className="text-sm text-destructive mt-1">{errors.theme_color.message}</p>
                )}
              </div>
              
              <div className="p-4 rounded-lg border-2" style={{ borderColor: watch('theme_color') }}>
                <p className="text-sm text-muted-foreground">Preview: This is how your community theme color will appear</p>
              </div>
            </TabsContent>

            <TabsContent value="roles" className="space-y-6">
              <div className="space-y-4">
                <h3 className="font-semibold flex items-center gap-2">
                  <Shield className="w-4 h-4 text-green-600" />
                  Contributor Permissions
                </h3>
                
                <div className="flex items-center justify-between">
                  <Label htmlFor="contributor_can_post">Can create posts</Label>
                  <Switch
                    id="contributor_can_post"
                    checked={watch('contributor_can_post')}
                    onCheckedChange={(checked) => setValue('contributor_can_post', checked)}
                  />
                </div>

                <div className="flex items-center justify-between">
                  <Label htmlFor="contributor_can_comment">Can comment on posts</Label>
                  <Switch
                    id="contributor_can_comment"
                    checked={watch('contributor_can_comment')}
                    onCheckedChange={(checked) => setValue('contributor_can_comment', checked)}
                  />
                </div>

                <div className="flex items-center justify-between">
                  <Label htmlFor="contributor_requires_approval">Requires post approval</Label>
                  <Switch
                    id="contributor_requires_approval"
                    checked={watch('contributor_requires_approval')}
                    onCheckedChange={(checked) => setValue('contributor_requires_approval', checked)}
                  />
                </div>
              </div>

              <div className="space-y-4 pt-4 border-t">
                <h3 className="font-semibold flex items-center gap-2">
                  <Shield className="w-4 h-4 text-blue-600" />
                  Moderator Permissions
                </h3>
                
                <div className="flex items-center justify-between">
                  <Label htmlFor="moderator_can_delete_posts">Can delete posts</Label>
                  <Switch
                    id="moderator_can_delete_posts"
                    checked={watch('moderator_can_delete_posts')}
                    onCheckedChange={(checked) => setValue('moderator_can_delete_posts', checked)}
                  />
                </div>

                <div className="flex items-center justify-between">
                  <Label htmlFor="moderator_can_ban_users">Can ban users</Label>
                  <Switch
                    id="moderator_can_ban_users"
                    checked={watch('moderator_can_ban_users')}
                    onCheckedChange={(checked) => setValue('moderator_can_ban_users', checked)}
                  />
                </div>

                <div className="flex items-center justify-between">
                  <Label htmlFor="moderator_can_edit_guidelines">Can edit guidelines</Label>
                  <Switch
                    id="moderator_can_edit_guidelines"
                    checked={watch('moderator_can_edit_guidelines')}
                    onCheckedChange={(checked) => setValue('moderator_can_edit_guidelines', checked)}
                  />
                </div>
              </div>
            </TabsContent>

            <TabsContent value="guidelines" className="space-y-4">
              <div>
                <Label htmlFor="guidelines">Community Guidelines</Label>
                <Textarea
                  id="guidelines"
                  {...register('guidelines')}
                  placeholder="Set rules and guidelines for your community members..."
                  rows={10}
                  className="font-mono text-sm"
                />
                {errors.guidelines && (
                  <p className="text-sm text-destructive mt-1">{errors.guidelines.message}</p>
                )}
                <p className="text-xs text-muted-foreground mt-1">
                  These guidelines will be visible to all members
                </p>
              </div>
            </TabsContent>
          </Tabs>

          <div className="flex justify-end gap-2 mt-6">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={loading}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={loading}>
              {loading ? 'Saving...' : 'Save Changes'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default CommunitySettingsDialog;
