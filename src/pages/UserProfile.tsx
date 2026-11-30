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
import { ProfileBadges } from '@/components/badges/ProfileBadges';
import { toEducation, toExperience, toLinks } from '../../supabase/functions/_shared/profileShape';

interface PublicProfile {
  display_name: string | null;
  avatar_url: string | null;
  about_me: string | null;
  expertise: string[] | null;
  background?: string | null;
  education?: unknown;
  experience?: unknown;
  professional_links?: unknown;
  social_links?: unknown;
  location?: string | null;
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
        .select('*')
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
  const experience = toExperience(profile?.experience);
  const education = toEducation(profile?.education);
  const linkGroups = [
    { title: 'Professional links', links: toLinks(profile?.professional_links) },
    { title: 'Social links', links: toLinks(profile?.social_links) },
  ].filter((g) => g.links.length);
  const period = (start: string, end: string) => [start, end].filter(Boolean).join(' – ');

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
                <div className="min-w-0">
                  <h1 className="text-2xl font-bold break-words">{name}</h1>
                  {profile.background && <p className="text-muted-foreground">{profile.background}</p>}
                  {profile.location && <p className="text-sm text-muted-foreground">{profile.location}</p>}
                </div>
              </div>
              {profile.about_me && <p className="whitespace-pre-wrap">{profile.about_me}</p>}
              {!!profile.expertise?.length && (
                <div className="flex flex-wrap gap-2">
                  {profile.expertise.map((item) => (
                    <Badge key={item} variant="secondary">{item}</Badge>
                  ))}
                </div>
              )}
              {!!experience.length && (
                <section className="space-y-3">
                  <h2 className="text-lg font-semibold">Experience</h2>
                  {experience.map((item, i) => (
                    <div key={i} className="break-words">
                      <p className="font-medium">{[item.title, item.company].filter(Boolean).join(' · ')}</p>
                      <p className="text-sm text-muted-foreground">{period(item.start, item.end)}</p>
                      {item.description && <p className="text-sm whitespace-pre-wrap">{item.description}</p>}
                    </div>
                  ))}
                </section>
              )}
              {!!education.length && (
                <section className="space-y-3">
                  <h2 className="text-lg font-semibold">Education</h2>
                  {education.map((item, i) => (
                    <div key={i} className="break-words">
                      <p className="font-medium">{item.school}</p>
                      <p className="text-sm text-muted-foreground">
                        {[item.degree, item.field, period(item.start, item.end)].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                  ))}
                </section>
              )}
              <ProfileBadges userId={userId ?? ''} />
              {linkGroups.map((group) => (
                <section key={group.title} className="space-y-1">
                  <h2 className="text-lg font-semibold">{group.title}</h2>
                  {group.links.map((link) => (
                    <a
                      key={link.url}
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className="block break-all text-primary hover:underline"
                    >
                      {link.label}: {link.url}
                    </a>
                  ))}
                </section>
              ))}
            </CardContent>
          </Card>
        )}
      </main>
      <Footer />
    </div>
  );
};

export default UserProfile;
