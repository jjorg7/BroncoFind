import React, { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { Amplify } from 'aws-amplify';
import { fetchAuthSession, signOut } from 'aws-amplify/auth';
import { Authenticator } from '@aws-amplify/ui-react';
import '@aws-amplify/ui-react/styles.css';

Amplify.configure({ Auth: { Cognito: { userPoolId: 'us-east-2_2F6BmJ7Tx', userPoolClientId: '1ru7d74ji6qhpfk8em2dopsfm4', loginWith: { email: true } } } });
window.BRONCOFIND_SIGN_OUT = signOut;
const authRoot = document.createElement('div'); authRoot.id = 'auth-root'; document.body.prepend(authRoot); document.querySelector('.app-shell')?.setAttribute('hidden', '');
function Gate() { return <Authenticator loginMechanisms={['email']}><AuthReady /></Authenticator>; }
function AuthReady() { useEffect(() => { (async () => { try { const session=await fetchAuthSession(); window.BRONCOFIND_AUTH_TOKEN=session.tokens?.idToken?.toString(); window.BRONCOFIND_ACCESS_TOKEN=session.tokens?.accessToken?.toString(); } catch (error) { console.error('BroncoFind auth session could not be loaded', error); } finally { document.documentElement.classList.remove('auth-pending'); document.querySelector('.app-shell')?.removeAttribute('hidden'); document.querySelector('#auth-root')?.setAttribute('hidden',''); window.dispatchEvent(new Event('broncofind-authenticated')); } })(); }, []); return null; }
createRoot(authRoot).render(<Gate />);
