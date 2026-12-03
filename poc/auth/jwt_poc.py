"""Local synthetic-token verification; not a Supabase gateway integration test."""
import unittest, uuid, time
import jwt
from cryptography.hazmat.primitives.asymmetric import ec

ISS='https://ordo.example.invalid/auth/v1'
AUD='authenticated'
A=str(uuid.UUID('11111111-1111-4111-8111-111111111111'))
B=str(uuid.UUID('22222222-2222-4222-8222-222222222222'))
KEY=ec.generate_private_key(ec.SECP256R1())
OTHER=ec.generate_private_key(ec.SECP256R1())

def issue(key=KEY, **changes):
    now=int(time.time())
    claims=dict(iss=ISS,aud=AUD,sub=A,role='authenticated',iat=now,exp=now+300)
    claims.update(changes)
    return jwt.encode(claims,key,algorithm='ES256')

def verify(token):
    c=jwt.decode(token,KEY.public_key(),algorithms=['ES256'],issuer=ISS,audience=AUD,options={'require':['iss','aud','sub','role','iat','exp']})
    if c['role']!='authenticated' or str(uuid.UUID(c['sub']))!=c['sub']:
        raise ValueError('invalid role or UUID')
    return c['sub']

class Checks(unittest.TestCase):
    def test_valid_a(self): self.assertEqual(verify(issue()),A)
    def test_valid_b(self): self.assertEqual(verify(issue(sub=B)),B)
    def test_wrong_signature(self):
        with self.assertRaises(jwt.InvalidSignatureError): verify(issue(key=OTHER))
    def test_wrong_issuer(self):
        with self.assertRaises(jwt.InvalidIssuerError): verify(issue(iss='https://other.example.invalid'))
    def test_wrong_audience(self):
        with self.assertRaises(jwt.InvalidAudienceError): verify(issue(aud='other'))
    def test_expired(self):
        with self.assertRaises(jwt.ExpiredSignatureError): verify(issue(exp=int(time.time())-1))
    def test_role_escalation(self):
        with self.assertRaises(ValueError): verify(issue(role='service_role'))
    def test_invalid_uuid(self):
        with self.assertRaises(ValueError): verify(issue(sub='not-a-uuid'))
    def test_missing_claim(self):
        claims=jwt.decode(issue(),options={'verify_signature':False}); del claims['exp']
        with self.assertRaises(jwt.MissingRequiredClaimError): verify(jwt.encode(claims,KEY,algorithm='ES256'))
    def test_wrong_algorithm(self):
        claims=jwt.decode(issue(),options={'verify_signature':False})
        with self.assertRaises(jwt.InvalidAlgorithmError): verify(jwt.encode(claims,'synthetic-only-secret-32-bytes-long',algorithm='HS256'))

if __name__=='__main__': unittest.main(verbosity=2)
