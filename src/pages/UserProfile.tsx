import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useUser } from '@clerk/react';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { supabase } from '@/integrations/supabase/client';

interface PublicProfile {
  display_name: string | null;
  avatar_url: string | null;
  about_me: string | null;
  expertise: string[] | null;
}

const UserProfile = () => {
  const { userId } = useParams();
  const { isLoaded, isSignedIn } = useUser();
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isLoaded) return;
    let active = true;
    setLoading(true);
    (async () => {
      const { data } = await supabase
        .from('public_profiles')
        .select('display_name, avatar_url, about_me, expertise')
        .eq('user_id', userId ?? '')
        .maybeSingle();
      if (!active) return;
      setProfile(data as PublicProfile | null);
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [userId, isLoaded, isSignedIn]);

  const name = profile?.display_name || 'Member';

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container mx-auto max-w-2xl px-4 py-8">
        {loading ? (
          <p className="text-muted-foreground">Loading profile…</p>
        ) : !profile ? (
          <div className="space-y-3">
            <p className="text-muted-foreground">
              {isSignedIn ? 'This profile is not available.' : 'Sign in to view profiles.'}
            </p>
            <Link to={isSignedIn ? '/explore' : '/sign-in'}>
              <Button>{isSignedIn ? 'Back to Explore' : 'Sign in'}</Button>
            </Link>
          </div>
        ) : (
          <Card>
            <CardContent className="space-y-4 pt-6">
              <div className="flex items-center gap-4">
                <Avatar className="h-16 w-16">
                  <AvatarImage src={profile.avatar_url || ''} />
                  <AvatarFallback>{name[0]}</AvatarFallback>
                </Avatar>
                <h1 className="text-2xl font-bold break-words">{name}</h1>
              </div>
              {profile.about_me && <p className="whitespace-pre-wrap">{profile.about_me}</p>}
              {!!profile.expertise?.length && (
                <div className="flex flex-wrap gap-2">
                  {profile.expertise.map((item) => (
                    <Badge key={item} variant="secondary">{item}</Badge>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </main>
      <Footer />
    </div>
  );
};

export default UserProfile;
