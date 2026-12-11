$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$outDir = Split-Path $PSScriptRoot -Parent
$sourceDir = 'C:/Users/janpe/.codex/generated_images/01a25929-5184-7a82-ade6-ff3253786c9f'
$items = @(
  @('rock-face','exec-0caa2d49-1615-45c7-b03f-2e8953feecee.png',2048,2048),
  @('rock-top','exec-70e573d1-5c10-4b8b-bbaa-6b48e492d52b.png',1024,1024),
  @('floor','exec-65cf0c18-9409-4a33-ad75-aa86683774fe.png',1024,1024),
  @('floor-edge','exec-9035a6fd-f8e9-4bc2-a46c-6d4eb22de26f.png',1024,1024),
  @('leaves','exec-0d63b38c-b601-4def-9d26-0e26394c15e0.png',1024,1024),
  @('bark','exec-9684fd12-705f-4991-a80a-842bcf358631.png',512,1024)
)
function New-Canvas($width,$height) {
  $bmp = [System.Drawing.Bitmap]::new([int]$width,[int]$height)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  return @($bmp,$g)
}
$font = [System.Drawing.Font]::new('Segoe UI',15)
$sheet,$sg = New-Canvas 1200 896
$sg.Clear([System.Drawing.Color]::FromArgb(26,28,31))
$records = @()
for ($i=0; $i -lt $items.Count; $i++) {
  $item=$items[$i]; $name=$item[0]; $w=[int]$item[2]; $h=[int]$item[3]
  $src=[System.Drawing.Image]::FromFile((Join-Path $sourceDir $item[1]))
  $bmp,$g=New-Canvas $w $h
  $g.DrawImage($src,0,0,$w,$h)
  $bmp.Save((Join-Path $outDir "$name.png"),[System.Drawing.Imaging.ImageFormat]::Png)
  $records += [pscustomobject]@{name=$name;sourceWidth=$src.Width;sourceHeight=$src.Height;width=$w;height=$h;resampled=($src.Width -ne $w -or $src.Height -ne $h)}
  $tw=512; $th=[int](512*$h/$w)
  $tile,$tg=New-Canvas ($tw*2) ($th*2)
  for($y=0;$y -lt 2;$y++){for($x=0;$x -lt 2;$x++){$tg.DrawImage($bmp,($x*$tw),($y*$th),$tw,$th)}}
  $tile.Save((Join-Path $PSScriptRoot "$name-2x2.png"),[System.Drawing.Imaging.ImageFormat]::Png)
  $sx=($i%3)*400; $sy=[int][Math]::Floor($i/3)*448
  $sg.DrawString($name,$font,[System.Drawing.Brushes]::White,($sx+12),($sy+10))
  $pw=[int](384*$w/$h); $px=$sx+8+[int]((384-$pw)/2)
  $sg.DrawImage($bmp,$px,($sy+48),$pw,384)
  $tg.Dispose();$tile.Dispose();$g.Dispose();$bmp.Dispose();$src.Dispose()
}
$sheet.Save((Join-Path $outDir 'texture-set-preview.png'),[System.Drawing.Imaging.ImageFormat]::Png)
$sg.Dispose();$sheet.Dispose()
$records | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $PSScriptRoot 'dimensions.json')

# Preview-only overlays; the production texture pixels are not changed.
$floor=[System.Drawing.Image]::FromFile((Join-Path $outDir 'floor.png'))
$edge=[System.Drawing.Image]::FromFile((Join-Path $outDir 'floor-edge.png'))
$blend,$bg=New-Canvas 1536 576
$bg.Clear([System.Drawing.Color]::FromArgb(26,28,31))
for($i=0;$i -lt 3;$i++){
  $bg.DrawImage($floor,($i*512),64,512,512)
  $alpha=[single]($i/2)
  $cm=[System.Drawing.Imaging.ColorMatrix]::new();$cm.Matrix33=$alpha
  $attr=[System.Drawing.Imaging.ImageAttributes]::new();$attr.SetColorMatrix($cm)
  $rect=[System.Drawing.Rectangle]::new(($i*512),64,512,512)
  $bg.DrawImage($edge,$rect,0,0,$edge.Width,$edge.Height,[System.Drawing.GraphicsUnit]::Pixel,$attr)
  $bg.DrawString((@('Floor','50% blend','Edge ground')[$i]),$font,[System.Drawing.Brushes]::White,($i*512+12),16)
  $attr.Dispose()
}
$blend.Save((Join-Path $PSScriptRoot 'floor-edge-blend.png'),[System.Drawing.Imaging.ImageFormat]::Png)
$bg.Dispose();$blend.Dispose();$edge.Dispose()
$read,$rg=New-Canvas 512 560
$rg.Clear([System.Drawing.Color]::FromArgb(26,28,31))
$rg.DrawImage($floor,0,48,512,512)
$rg.DrawString('1 m silhouette / 16 m tile',$font,[System.Drawing.Brushes]::White,8,10)
$brush=[System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(24,23,25))
$rg.FillEllipse($brush,253,285,7,7)
$points=[System.Drawing.Point[]]@([System.Drawing.Point]::new(256,291),[System.Drawing.Point]::new(247,316),[System.Drawing.Point]::new(266,316))
$rg.FillPolygon($brush,$points)
$read.Save((Join-Path $PSScriptRoot 'floor-readability.png'),[System.Drawing.Imaging.ImageFormat]::Png)
$brush.Dispose();$rg.Dispose();$read.Dispose();$floor.Dispose();$font.Dispose()

Add-Type -ReferencedAssemblies @([System.Drawing.Bitmap].Assembly.Location,[System.Drawing.Color].Assembly.Location,'System.Runtime','System.Private.Windows.GdiPlus','System.Private.Windows.Core') -TypeDefinition @'
using System;
using System.Drawing;
public class TextureStats {
  static double Diff(Color a,Color b){return (Math.Abs(a.R-b.R)+Math.Abs(a.G-b.G)+Math.Abs(a.B-b.B))/3.0;}
  public static double[] Measure(string path){
    using(var b=new Bitmap(path)){
      double lr=0,tb=0,dx=0,dy=0,r=0,g=0,bl=0,l=0,l2=0,n=0,nx=0,ny=0;
      for(int y=0;y<b.Height;y++)lr+=Diff(b.GetPixel(0,y),b.GetPixel(b.Width-1,y));
      for(int x=0;x<b.Width;x++)tb+=Diff(b.GetPixel(x,0),b.GetPixel(x,b.Height-1));
      for(int y=0;y<b.Height;y+=4)for(int x=0;x<b.Width;x+=4){
        var c=b.GetPixel(x,y);r+=c.R;g+=c.G;bl+=c.B;double v=.2126*c.R+.7152*c.G+.0722*c.B;l+=v;l2+=v*v;n++;
        if(x+1<b.Width){dx+=Diff(c,b.GetPixel(x+1,y));nx++;}
        if(y+1<b.Height){dy+=Diff(c,b.GetPixel(x,y+1));ny++;}
      }
      return new double[]{lr/b.Height,tb/b.Width,dx/nx,dy/ny,r/n,g/n,bl/n,Math.Sqrt(l2/n-(l/n)*(l/n))};
    }
  }
}
'@
$metrics=@()
foreach($item in $items){
  $m=[TextureStats]::Measure((Join-Path $outDir ($item[0]+'.png')))
  $metrics += [pscustomobject]@{name=$item[0];leftRightEdgeMeanDifference=$m[0];topBottomEdgeMeanDifference=$m[1];interiorHorizontalNeighborDifference=$m[2];interiorVerticalNeighborDifference=$m[3];meanR=$m[4];meanG=$m[5];meanB=$m[6];luminanceStdDev=$m[7]}
}
$metrics | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $PSScriptRoot 'metrics.json')
$metrics | Format-Table -AutoSize
