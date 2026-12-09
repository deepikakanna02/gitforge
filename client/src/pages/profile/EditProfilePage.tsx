import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Save, Upload, Loader2 } from 'lucide-react';
import { usersApi, authApi, getApiError } from '@services/api';
import { useAuthStore } from '@store/authStore';
import { useToast } from '@components/ui/Toast';
import { useForm } from 'react-hook-form';
import { getAvatarUrl } from '@utils/index';

interface ProfileFormData {
  displayName: string;
  bio: string;
  website: string;
  company: string;
  location: string;
  twitterUsername: string;
  emailVisibility: 'public' | 'private';
}

const EditProfilePage: React.FC = () => {
  const { user, updateUser } = useAuthStore();
  const { success, error } = useToast();
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const queryClient = useQueryClient();

  const { register, handleSubmit, formState: { isSubmitting, isDirty } } = useForm<ProfileFormData>({
    defaultValues: {
      displayName: user?.displayName || '',
      bio: user?.bio || '',
      website: user?.website || '',
      company: user?.company || '',
      location: user?.location || '',
      twitterUsername: user?.twitterUsername || '',
      emailVisibility: user?.emailVisibility || 'private',
    },
  });

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAvatarFile(file);
    setAvatarPreview(URL.createObjectURL(file));
  };

  const handleAvatarUpload = async () => {
    if (!avatarFile) return;
    setUploading(true);
    try {
      const res = await usersApi.uploadAvatar(avatarFile);
      updateUser({ avatar: res.data.data.avatar });
      setAvatarFile(null);
      success('Avatar updated!');
    } catch (err) {
      error(getApiError(err));
    } finally {
      setUploading(false);
    }
  };

  const onSubmit = async (data: ProfileFormData) => {
    try {
      const res = await usersApi.updateProfile(data as unknown as Record<string, unknown>);
      updateUser(res.data.data.user);
      queryClient.invalidateQueries({ queryKey: ['profile', user?.username] });
      success('Profile updated!');
    } catch (err) {
      error(getApiError(err));
    }
  };

  return (
    <div className="page-container py-10 max-w-3xl">
      <h1 className="text-2xl font-bold text-fg-DEFAULT mb-8">Public profile</h1>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
        <form onSubmit={handleSubmit(onSubmit)} className="md:col-span-2 space-y-5">
          <div>
            <label className="block text-sm font-medium text-fg-DEFAULT mb-1.5">Name</label>
            <input {...register('displayName')} type="text" className="input" placeholder="Your full name" />
          </div>

          <div>
            <label className="block text-sm font-medium text-fg-DEFAULT mb-1.5">Bio</label>
            <textarea {...register('bio')} rows={3} className="input resize-none" placeholder="Tell us a little about yourself" />
          </div>

          <div>
            <label className="block text-sm font-medium text-fg-DEFAULT mb-1.5">Website</label>
            <input {...register('website')} type="url" className="input" placeholder="https://example.com" />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-fg-DEFAULT mb-1.5">Company</label>
              <input {...register('company')} type="text" className="input" placeholder="@company" />
            </div>
            <div>
              <label className="block text-sm font-medium text-fg-DEFAULT mb-1.5">Location</label>
              <input {...register('location')} type="text" className="input" placeholder="City, Country" />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-fg-DEFAULT mb-1.5">Twitter username</label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-fg-subtle text-sm">@</span>
              <input {...register('twitterUsername')} type="text" className="input pl-7" placeholder="username" />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-fg-DEFAULT mb-1.5">Email visibility</label>
            <select {...register('emailVisibility')} className="input">
              <option value="private">Private</option>
              <option value="public">Public</option>
            </select>
          </div>

          <button type="submit" disabled={isSubmitting || !isDirty} className="btn-primary btn">
            {isSubmitting ? <><Loader2 className="w-4 h-4 animate-spin" /> Saving...</> : <><Save className="w-4 h-4" /> Save profile</>}
          </button>
        </form>

        {/* Avatar */}
        <div className="flex flex-col items-center">
          <img
            src={avatarPreview || getAvatarUrl(user?.avatar, user?.username)}
            alt="Avatar"
            className="w-36 h-36 rounded-full avatar mb-4"
          />
          <label className="btn-secondary btn cursor-pointer mb-2">
            <Upload className="w-4 h-4" />
            <span>Upload avatar</span>
            <input type="file" accept="image/*" className="hidden" onChange={handleAvatarChange} />
          </label>
          {avatarFile && (
            <button onClick={handleAvatarUpload} disabled={uploading} className="btn-primary btn-sm w-full">
              {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Save avatar'}
            </button>
          )}
          <p className="text-xs text-fg-subtle mt-2 text-center">JPG, PNG, GIF max 5MB</p>
        </div>
      </div>
    </div>
  );
};

export default EditProfilePage;
