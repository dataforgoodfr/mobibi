# /// script
# dependencies = [
#     "requests",
#     "pandas",
# ]
# ///

from pathlib import Path

import pandas as pd
import requests

URL_TRIC = "https://parlement.tricoteuses.fr"

MAP_DEPARTEMENT = {
    "01": "Ain",
    "02": "Aisne",
    "03": "Allier",
    "04": "Alpes-de-Haute-Provence",
    "05": "Hautes-Alpes",
    "06": "Alpes-Maritimes",
    "07": "Ardèche",
    "08": "Ardennes",
    "09": "Ariège",
    "10": "Aube",
    "11": "Aude",
    "12": "Aveyron",
    "13": "Bouches-du-Rhône",
    "14": "Calvados",
    "15": "Cantal",
    "16": "Charente",
    "17": "Charente-Maritime",
    "18": "Cher",
    "19": "Corrèze",
    "21": "Côte-d'Or",
    "22": "Côtes-d'Armor",
    "23": "Creuse",
    "24": "Dordogne",
    "25": "Doubs",
    "26": "Drôme",
    "27": "Eure",
    "28": "Eure-et-Loir",
    "29": "Finistère",
    "2A": "Corse-du-Sud",
    "2B": "Haute-Corse",
    "30": "Gard",
    "31": "Haute-Garonne",
    "32": "Gers",
    "33": "Gironde",
    "34": "Hérault",
    "35": "Ille-et-Vilaine",
    "36": "Indre",
    "37": "Indre-et-Loire",
    "38": "Isère",
    "39": "Jura",
    "40": "Landes",
    "41": "Loir-et-Cher",
    "42": "Loire",
    "43": "Haute-Loire",
    "44": "Loire-Atlantique",
    "45": "Loiret",
    "46": "Lot",
    "47": "Lot-et-Garonne",
    "48": "Lozère",
    "49": "Maine-et-Loire",
    "50": "Manche",
    "51": "Marne",
    "52": "Haute-Marne",
    "53": "Mayenne",
    "54": "Meurthe-et-Moselle",
    "55": "Meuse",
    "56": "Morbihan",
    "57": "Moselle",
    "58": "Nièvre",
    "59": "Nord",
    "60": "Oise",
    "61": "Orne",
    "62": "Pas-de-Calais",
    "63": "Puy-de-Dôme",
    "64": "Pyrénées-Atlantiques",
    "65": "Hautes-Pyrénées",
    "66": "Pyrénées-Orientales",
    "67": "Bas-Rhin",
    "68": "Haut-Rhin",
    "69": "Rhône",
    "70": "Haute-Saône",
    "71": "Saône-et-Loire",
    "72": "Sarthe",
    "73": "Savoie",
    "74": "Haute-Savoie",
    "75": "Paris",
    "76": "Seine-Maritime",
    "77": "Seine-et-Marne",
    "78": "Yvelines",
    "79": "Deux-Sèvres",
    "80": "Somme",
    "81": "Tarn",
    "82": "Tarn-et-Garonne",
    "83": "Var",
    "84": "Vaucluse",
    "85": "Vendée",
    "86": "Vienne",
    "87": "Haute-Vienne",
    "88": "Vosges",
    "89": "Yonne",
    "90": "Territoire de Belfort",
    "91": "Essonne",
    "92": "Hauts-de-Seine",
    "93": "Seine-Saint-Denis",
    "94": "Val-de-Marne",
    "95": "Val-d'Oise",
    "971": "Guadeloupe",
    "972": "Martinique",
    "973": "Guyane",
    "974": "La Réunion",
    "975": "Saint-Pierre-et-Miquelon",
    "976": "Mayotte",
    "977": "Saint-Barthélemy",
    "978": "Saint-Martin",
    "986": "Wallis-et-Futuna",
    "987": "Polynésie française",
    "988": "Nouvelle-Calédonie",
    "99": "Français établis hors de France",
}

IMPORT_COLS = [
    "externalRef",
    "firstName",
    "lastName",
    "role",
    "shortDescription",
    "politicalGroup",
    "district",
    "area",
    "tags",
    "email",
    "twitter",
    "instagram",
    "phone",
]

EXTRA_COLS = [
    "groupe",
    "departement",
    "circonscription",
    "autres_emails",
    "telephone",
    "bluesky",
    "facebook",
    "linkedin",
    "site_web",
]

# 1. Députés actifs
res = requests.get(
    f"{URL_TRIC}/v2/acteurs",
    params={"perPage": 600, "chambre": "AN", "actif": "true"},
    timeout=30,
)
res.raise_for_status()

deputes = pd.json_normalize(res.json()["data"])
deputes = deputes.rename(
    columns={
        "uid": "id",
        "groupeParlementaire.libelle": "groupe",
        "groupeParlementaire.libelleAbrege": "groupeAbrev",
        "circonscription.numCirco": "circo",
        "circonscription.numDepartement": "dep",
    }
)
deputes = deputes.dropna(subset=["circo"])[
    ["id", "civ", "nom", "prenom", "groupe", "groupeAbrev", "circo", "dep", "compteBluesky"]
]

# 2. Contacts électroniques
res_contacts = requests.get(
    f"{URL_TRIC}/adressesElectroniques/json",
    params={"perPage": 10000},
    timeout=30,
)
res_contacts.raise_for_status()

contacts = pd.json_normalize(res_contacts.json()["data"])
contacts = contacts.dropna(subset=["valElec"])
contacts = contacts.rename(columns={"acteurRefUid": "id", "valElec": "valeur"})[
    ["uid", "id", "typeLibelle", "valeur"]
]
contacts["valeur"] = contacts["valeur"].astype(str).str.strip()
contacts = contacts.drop_duplicates(subset=["id", "valeur"])

is_an_email = contacts["valeur"].str.endswith("@assemblee-nationale.fr", na=False)
is_other_email = (contacts["typeLibelle"] == "Mèl") & (~is_an_email)
contacts.loc[is_an_email, "typeLibelle"] = "Email_officiel"
contacts.loc[is_other_email, "typeLibelle"] = "Autres_emails"

# 3. Pivot en format large (1 ligne par député)
contacts_pivot = contacts.pivot_table(
    index="id",
    columns="typeLibelle",
    values="valeur",
    aggfunc=lambda x: "; ".join(x.astype(str)),
).reset_index()
contacts_pivot.columns.name = None
contacts_pivot = contacts_pivot.drop(
    columns=["Url sénateur", "Télécopie"], errors="ignore"
)

# 4. Fusion et mise en forme
df = deputes.merge(contacts_pivot, on="id", how="left")
df["externalRef"] = "an:" + df["id"].astype(str).str.strip()
if df["externalRef"].duplicated().any():
    raise ValueError("Doublons détectés dans externalRef.")

df["role"] = df["civ"].map({"Mme": "Députée"}).fillna("Député")
df["shortDescription"] = ""
df["tags"] = ""
df["phone"] = ""

df = df.rename(
    columns={
        "prenom": "firstName",
        "nom": "lastName",
        "groupeAbrev": "politicalGroup",
        "Email_officiel": "email",
        "Twitter": "twitter",
        "Instagram": "instagram",
        "dep": "departement",
        "circo": "circonscription",
        "Autres_emails": "autres_emails",
        "Telephone": "telephone",
        "compteBluesky": "bluesky",
        "Facebook": "facebook",
        "LinkedIn": "linkedin",
        "Site internet": "site_web",
    }
)

df["departement"] = (
    df["departement"]
    .astype("string")
    .str.strip()
    .str.replace(r"\.0$", "", regex=True)
    .str.zfill(2)
)
circ_int = pd.to_numeric(df["circonscription"], errors="coerce").astype("Int64")
df["circonscription"] = circ_int.astype("string").str.zfill(2)

dept_names = df["departement"].map(MAP_DEPARTEMENT)
suffix = circ_int.map(lambda n: "1re" if n == 1 else f"{int(n)}e")
df["district"] = dept_names + " (" + suffix + " circ.)"
df["area"] = "fr-circo:" + df["departement"] + "-" + df["circonscription"]

for col in ["twitter", "instagram"]:
    if col in df.columns:
        df[col] = (
            df[col]
            .astype("string")
            .str.strip()
            .str.replace(
                r"^https?://(www\.)?(twitter\.com|x\.com|instagram\.com)/",
                "",
                regex=True,
            )
            .str.strip("/")
            .str.lstrip("@")
        )

final_df = df.reindex(columns=IMPORT_COLS + EXTRA_COLS).astype("string").fillna("")

# 5. Export CSV
output_path = Path("out/deputes.csv")
output_path.parent.mkdir(parents=True, exist_ok=True)
final_df.to_csv(output_path, index=False, encoding="utf-8")
print(f"Exporté : {output_path} ({len(final_df)} lignes)")