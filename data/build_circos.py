# /// script
# dependencies = [
#     "requests",
#     "geopandas",
#     "shapely",
#     "math",
#     "sys"
# ]
# ///

import requests
import geopandas as gpd
from shapely.geometry import Polygon
from shapely import maximum_inscribed_circle
from shapely import coverage_clean
from shapely.geometry.base import BaseGeometry
import math
import sys

# === 1. import map from data.gouv.fr, the map has been initially published by Mapotempo
    #the map is built on top of a project carried out by Toxicode https://www.toxicode.fr/circonscriptions
    #The initial ressource on data.gouv is not available anymore, it has been shared by opendatarchives via the community ressources tab
    #The map has been compared with the INSEE map, a trusted source, for validation.

server_mapo = "https://www.data.gouv.fr/api/1/datasets/r/e10a9c44-e122-4b35-8bca-25f87d953d25"
response_mapo = requests.get(server_mapo)
response_mapo.raise_for_status()
# === 2. convert response to geodataframe
gdf_mapo = gpd.read_file(response_mapo.content)

# === 3. group polygons by REF (circo). as_index=False to keep REF as a column of the geodataframe
gdf_mapo = gdf_mapo.dissolve(by="REF", as_index=False)

# === 4. convert to EPSG:2154 (RGF93/Lambert-93, official projection for Metropolitan France), gdf_mapo is initially in ESPG:4326)
gdf_mapo_2154 = gdf_mapo.to_crs(epsg=2154)

# === 5. map coverage repairs (close gaps and resolve overlaps)
    # === a. function to return max diameter of circles contained by gaps

def max_gap_width(geom= BaseGeometry):
        # i. Merge all polygons into one
    dissolved = geom.union_all()

        # ii. Extract interior holes as individual Polygons
    gaps = []
    geoms = [dissolved] if dissolved.geom_type == "Polygon" else dissolved.geoms

    for poly in geoms:
        for interior in poly.interiors:
            gaps.append(Polygon(interior))

    gaps_gdf = gpd.GeoDataFrame(geometry=gaps, crs=geom.crs)

        # iii. Calculate max width of the gaps
    if not gaps_gdf.empty:
        gaps_gdf["max_width"] = gaps_gdf.geometry.apply(
            lambda geom: maximum_inscribed_circle(geom).length * 2
        )
        max_gap_width = gaps_gdf["max_width"].max()
    else:
        max_gap_width = 0.0
        #round up the value
    return math.ceil(max_gap_width)

    # === b. maximum gap

max_gap = max_gap_width(gdf_mapo_2154)

    # === d. repair coverage (starting with the overlaps)

gdf_mapo_2154_clean_step1 = gdf_mapo_2154.copy()
        #we use a snappping_distance 2.0 (avoid over simplify the edges) and a gap_width=0.0
        # this step will resolve overlaps without touching the gaps 
gdf_mapo_2154_clean_step1.geometry = coverage_clean(
    gdf_mapo_2154_clean_step1.geometry.values,
    gap_width=0.0,
    snapping_distance=2.0,
    merge_strategy="longest_border"
)

        #we use the max gap width to correct close all the gaps
gdf_mapo_2154_clean = gdf_mapo_2154_clean_step1.copy()
gdf_mapo_2154_clean.geometry = coverage_clean (
    gdf_mapo_2154_clean.geometry.values,
    gap_width=max_gap,
    snapping_distance=2.0,
    merge_strategy="longest_border"
)

        #check if coverage is valid, end script if not
if not gdf_mapo_2154_clean.is_valid_coverage() :
    sys.exit("Error : The coverage of the geometry could not be repaired")

# === 6. Simplify map
gdf_mapo_2154_simplified = gdf_mapo_2154_clean.copy()
    # tolerance = 150 has been chosen to respect constraint max fle size of final file of 8Mb
gdf_mapo_2154_simplified.geometry = gdf_mapo_2154_simplified.geometry.simplify_coverage(tolerance=150)

# === 7. Retrieve attributes from SciencePo maintained map
server_arcgis = "https://services-eu1.arcgis.com/bFTOZwh6Wo1fgzl7/ArcGIS/rest/services/Circonscriptions_legislatives_France/FeatureServer"
response_scpo = requests.get(
    server_arcgis + "/0/query", #endpoint of the geocoding service
    params={
        "where": "1=1",
        "outFields": "code_dpt,nom_dpt,num_circ,Circonscription", #attributes needed from the source
        "returnGeometry": "false",
        "f": "json"
    }
)
response_scpo.raise_for_status()
gdf_scpo = gpd.read_file(response_scpo.content)
        #test if the geodataframe contains 566 rows, exit if not
if len(gdf_scpo.index) != 566 :
    sys.exit("Error : the table attributes from SciencePo source does not contain 566 rows")
        #drop column with empty geometry
gdf_scpo = gdf_scpo.drop("geometry",axis=1)
# === 8. Prepare goedataframes for join
    # === a. Sc. Po gdf
        # change code_dpt of COM and DROM to number format
gdf_scpo = gdf_scpo.replace({'code_dpt' : { 'ZA':'971' , 'ZM':'976' , 'ZD':'974' , 'ZB':'972' , 'ZC':'973' , 'ZN' : '988', 'ZS' : '975', 'ZX' : '977978', 'ZW' : '986', 'ZP' : '987' }})
        #change num_circ to a 2 digts format
gdf_scpo["num_circ"] = gdf_scpo["num_circ"].str.zfill(2)
        #change code_dpt to a 6 digits format (to cover the SAINT-MARTIN/SAINT-BARTHELEMY case)
gdf_scpo["code_dpt"] = gdf_scpo["code_dpt"].str.zfill(6)
        #id_circo combining code_dpt and num_circ
gdf_scpo["id_circo"] = gdf_scpo["code_dpt"] + "-" + gdf_scpo["num_circ"]
        #label combining nom_dpt and Circonscription only if the two values are different, else we had "- circonscription unique" at the end
gdf_scpo["label"] = (gdf_scpo["nom_dpt"].str.lower() + " - " + gdf_scpo["Circonscription"]).where(gdf_scpo["nom_dpt"].str.lower()!=gdf_scpo["Circonscription"].str.lower(),gdf_scpo["nom_dpt"].str.lower() + " - circonscription unique")

    # === b. Mapotempo gdf
        # merge Saint-Barthelemy (978) and Saint Martin (977) rows
merged = gdf_mapo_2154_simplified.query("REF in ('977-01','978-01')").dissolve(aggfunc="first", as_index=False)
merged["REF"] = "977978-01"
        # filter out the merged rows
remain = gdf_mapo_2154_simplified.query("REF not in ('977-01','978-01')")
        #concat merged and remain
gdf_mapo_2154_join = gpd.GeoDataFrame(gpd.pd.concat([remain,merged],ignore_index = True),crs=gdf_mapo_2154_simplified.crs)
        #test if geodataframe contains 566 rows, exit if not
if len(gdf_mapo_2154_join.index) != 566 :
    sys.exit("Error : the geodaframe from Mapotemp, after corrections, does not contain 566 rows.")
        #keep columns useful for join
gdf_mapo_2154_join = gdf_mapo_2154_join[["REF","geometry"]]
        #fill the REF values with leading zeros to respect common format with other gdf
gdf_mapo_2154_join["REF"] = gdf_mapo_2154_join["REF"].str.zfill(9)

# === 9. Join dataframes
gdf_final_2154 = gdf_mapo_2154_join.join(gdf_scpo.set_index("id_circo"), on="REF")

# === 10. Convert back to ESPG:4326
gdf_final_4326 = gdf_final_2154.to_crs(epsg = 4326)

# === 11. Save to geoJSON
gdf_final_4326.to_file("data/out/circo.geojson",driver="GeoJSON")